"""bench.py VARIANT [-n reps] [-j parallel] [--env K=V ...] [task filter ...]: runs Factory with the real model on prepared tasks and judges with hidden tests."""
import sys,os,json,time,threading,subprocess,tempfile,glob,shutil,re
HERE=os.path.dirname(os.path.abspath(__file__))
R=os.environ.get('FACTORY_BENCH') or os.path.expanduser('~/.cache/factory-bench')
sys.path[:0]=[HERE+'/../tests',HERE]
import e2e,prep
from concurrent.futures import ThreadPoolExecutor
import argparse
a=argparse.ArgumentParser();a.add_argument('variant');a.add_argument('-n',type=int,default=1);a.add_argument('-j',type=int,default=4);a.add_argument('--env',action='append',default=[]);a.add_argument('--minutes',type=float,default=45);a.add_argument('--bin',default=HERE+'/../out/factory');a.add_argument('tasks',nargs='*')
A=a.parse_args();KEYDIR=os.path.expanduser('~/.config/factory-test')
MIN_BALANCE=float(os.environ.get('MIN_BALANCE','1'))
class Real(e2e.App):
    def __init__(s,d):
        s.t=json.load(open(d+'/task.json'));s.d=d
        s.dir=tempfile.mkdtemp(prefix='fb-',dir=R+'/runs');s.home=s.dir+'/home';s.events=[];s.proc=None
        class M: problem='';leaks=[];url='https://api.deepseek.com';close=lambda s:None
        s.model=M();s.web=None;s.config=KEYDIR
        shutil.copytree(d+'/git',s.dir+'/git');s.remote=f"{s.dir}/git/{s.t['repo']}.git"
        os.mkdir(s.dir+'/gh');shutil.copy(d+'/gh.json',s.dir+'/gh/data.json')
        open(s.dir+'/gitconfig','w').write(f'[user]\nname = Test\nemail = test@example.com\n[url "file://{s.dir}/git/"]\ninsteadOf = https://github.com/\n')
        import socket
        with socket.socket() as k: k.bind(('127.0.0.1',0));s.port=k.getsockname()[1]
        s.start()
    def start(s):
        env={**os.environ,'FACTORY_HOME':s.home,'FACTORY_CONFIG':s.config,'FACTORY_PORT':str(s.port),'FACTORY_GH':os.path.dirname(os.path.dirname(A.bin))+'/tests/fake_gh','FACTORY_NO_OPEN':'1','FAKE_GH':s.dir+'/gh','GIT_CONFIG_GLOBAL':s.dir+'/gitconfig'}
        for kv in A.env: k,v=kv.split('=',1);env[k]=v
        s.log=open(s.dir+'/log','a');s.proc=subprocess.Popen([A.bin],env=env,stdout=s.log,stderr=s.log)
        for _ in range(100):
            time.sleep(.1)
            try: s.token=open(s.home+'/token').read().strip();s.state();return
            except Exception: pass
        raise RuntimeError('no start')
lock=threading.Lock()
def balance():
    k=open(KEYDIR+'/key').read().strip()
    o=subprocess.run(['curl','-sS','-m','20','-K','-','https://api.deepseek.com/user/balance'],input=f'header = "Authorization: Bearer {k}"',capture_output=True,text=True).stdout
    return float(json.loads(o)['balance_infos'][0]['total_balance'])
import fairjudge
def one(d):
    if balance()<MIN_BALANCE:
        print('SKIP: money limit',os.path.basename(d),flush=True);return {'task':os.path.basename(d),'pass':False,'cost':0,'min':0}
    r={'variant':A.variant,'task':os.path.basename(d),'pass':False};app=None;t0=time.time();cards=[]
    try:
        app=Real(d);id=app.drop(f"https://github.com/{app.t['repo']}/issues/{app.t['issue']}")
        while True:
            time.sleep(2);st=app.state();j=next(x for x in st['jobs'] if x['id']==id)
            if j['status'] in('done','failed','stopped','watching'):break
            if time.time()-t0>A.minutes*60: r['why']='time';app.post('/api/stop',job=id);break
            for c in st['inbox']:
                o=next((o for o in c['options'] if o['recommended']),None)
                cards.append(c['kind']+': '+c['title'][:80]);
                if len(cards)>6 or not o: app.post('/api/stop',job=id);r['why']='cards';break
                app.post('/api/answer',card=c['id'],choice=o['id'],text='')
        r.update(status=j['status'],turns=j['turns'],cost=round(j['cost_usd'],4),model=j['model'],error=j.get('error'))
        jd=f"{app.home}/jobs/{id}";pf=jd+'/patch.diff';patch=open(pf,'rb').read() if os.path.exists(pf) else b''
        # The hidden tests replace test files, so only the change outside of them counts.
        r['patch']=len(patch)
        if patch.strip():
            src=b''.join(p for p in re.split(rb'(?m)^(?=diff --git )',patch) if p.strip() and not re.search(rb'(^|[/_.])(tests?|spec|testing|__tests__)([/_.]|$)',p.split(b'\n',1)[0].split(b' b/')[-1]))
            r['pass'],out=prep.judge(d,src);r['judge']=out[-600:]
        ev=[json.loads(l) for l in open(jd+'/events.jsonl')];r['rounds']=sum(e['type']=='stage' and e['stage']=='check' and e['status']=='start' for e in ev)
        r['fails']=[e.get('note','') for e in ev if e['type']=='stage' and e['status']=='fail']
        out=f"{R}/out/{A.variant}/{r['task']}-{int(t0)}";os.makedirs(out);[shutil.copy(jd+'/'+f,out) for f in('events.jsonl','messages.jsonl','patch.diff','reviewed.diff','review.jsonl','job.json') if os.path.exists(jd+'/'+f)];r['out']=out
        t=r['task']
        if os.path.exists(f'{HERE}/fair/{t}'):
            for n in('reviewed.diff','patch.diff'):
                if os.path.exists(out+'/'+n):
                    v=fairjudge.judge(t,open(out+'/'+n,'rb').read());r['fair_'+n[:5]]=f"{v['passed']}/{v['total']}";r['fair_failed_'+n[:5]]=v.get('failed_names')
        rec=json.load(open(jd+'/job.json'));r['rev']={k:rec.get(k) for k in('review_turns','review_ms','review_cost','review_found')}
    except Exception as e:
        r['why']=repr(e)[:300]
        if app: r['exit']=app.proc.poll();r['log']=open(app.dir+'/log').read()[-1500:];shutil.copytree(app.dir,R+'/crash-'+os.path.basename(app.dir),symlinks=True)
    r['min']=round((time.time()-t0)/60,1);r['cards']=cards
    if app:
        try: app.close();shutil.rmtree(app.dir,ignore_errors=True)
        except Exception as e: r['close']=repr(e)[:100]
    with lock:
        open(R+'/results.jsonl','a').write(json.dumps(r)+'\n');print(A.variant,r['task'],'PASS' if r['pass'] else 'fail',r.get('status'),r.get('why',''),f"turns={r.get('turns')} ${r.get('cost')} {r['min']}min rounds={r.get('rounds')} fair before={r.get('fair_revie')} after={r.get('fair_patch')} rev={json.dumps(r.get('rev'))[:400]}",cards,flush=True)
    return r
if __name__=='__main__':
    os.makedirs(R+'/runs',exist_ok=True)
    ds=[os.path.dirname(p) for p in sorted(glob.glob(R+'/tasks/*/ok'))];ds=[d for d in ds if not A.tasks or any(t in d for t in A.tasks)]*A.n
    with ThreadPoolExecutor(A.j) as p: rs=list(p.map(one,ds))
    print(f"== {A.variant}: {sum(r['pass'] for r in rs)}/{len(rs)} ${sum(r.get('cost') or 0 for r in rs):.3f} median {sorted(r['min'] for r in rs)[len(rs)//2]} min")
