#!/usr/bin/env python3
"""python3 fairjudge.py <task> <patch.diff>: applies a patch without its test files, adds R/fair/<task>, runs its cmd, prints JSON.
python3 fairjudge.py --all: judges all saved patches of the fair tasks, 3 containers at once, and writes fair_results.jsonl."""
import json,subprocess,re,os,sys,glob
from concurrent.futures import ThreadPoolExecutor
HERE=os.path.dirname(os.path.abspath(__file__))
R=os.environ.get('FACTORY_BENCH') or os.path.expanduser('~/.cache/factory-bench')
TEST=re.compile(r'(^|/)(tests?|testing|__tests__|testdata)/|_test\.go$|(^|/)test_[^/]*\.py$|_test\.py$|(^|/)conftest\.py$|\.(test|spec)\.[cm]?[jt]sx?$')
def strip(patch):
    """Drops each file section of the patch that is a test file."""
    out=[]
    for p in re.split(rb'(?m)^(?=diff --git )',patch):
        m=re.match(rb'diff --git a/(.*?) b/(.*)',p)
        if m and not TEST.search(m[2].decode(errors='replace').strip()): out.append(p)
    return b''.join(out)
def names(fair):
    n=[]
    for d,_,fs in os.walk(fair):
        for f in fs:
            s=open(os.path.join(d,f),errors='replace').read()
            if f.endswith('.py'): n+=re.findall(r'(?m)^def (test_fair_\w+)',s)
            if f.endswith('_test.go'): n+=re.findall(r'(?m)^func (TestFair\w+)',s)
    return n
def pod(*a,**k): return subprocess.run(['podman',*a],capture_output=True,**k)
def judge(task,patch,fair=None,raw=False,extra=None):
    fair=fair or f'{HERE}/fair/{task}';t=json.load(open(f'{R}/tasks/{task}/task.json'));want=names(fair)
    cmd=extra or open(fair+'/cmd').read().strip()
    bad=lambda e:{'passed':0,'failed':len(want),'total':len(want),'full':False,'failed_names':want,'error':e}
    p=pod('run','-d','--label','eval=fair','--network=none','--memory=4g',t['image'],'sleep','900')
    c=p.stdout.decode().strip()
    if p.returncode: return bad('container: '+p.stderr.decode()[-300:])
    try:
        body=strip(patch)
        if body.strip():
            r=pod('exec','-i','-w','/work',c,'git','apply','--whitespace=nowarn','-',input=body)
            if r.returncode: return bad('patch does not apply: '+r.stderr.decode()[-300:])
        for f in os.listdir(fair):
            if f!='cmd': pod('cp',f'{fair}/{f}/.' if os.path.isdir(f'{fair}/{f}') else f'{fair}/{f}',f'{c}:/work/{f}')
        r=pod('exec','-w','/work',c,'timeout','300','bash','-c',cmd)
        o=re.sub(r'\x1b\[[0-9;]*m','',(r.stdout+r.stderr).decode(errors='replace'))
    finally: pod('rm','-f','-t0',c)
    if raw: return o
    st={}
    for s,n in re.findall(r'(?m)^(PASSED|FAILED|ERROR) \S*?::(test_fair_\w+)',o)+re.findall(r'(?m)^--- (PASS|FAIL|SKIP): (TestFair\w+)',o):
        st.setdefault(n,[]).append(s in('PASSED','PASS'))
    # A test function with parameters passes if each of its cases passes. A test with no result (build error, crash) fails.
    ok=[n for n in want if st.get(n) and all(st[n])];no=[n for n in want if n not in ok]
    d={'passed':len(ok),'failed':len(no),'total':len(want),'full':not no and bool(want),'failed_names':no}
    if no: d['log']=o[-3000:]
    return d
def one(p):
    v,n=p.split('/')[-3:-1]
    tasks=os.listdir(HERE+'/fair');task=n.rsplit('-',1)[0]
    # The -stopped folders have the number of the issue, not of the pull request.
    task={'spf13-pflag-562':'spf13-pflag-564','urfave-cli-2574':'urfave-cli-2575'}.get(task,task)
    if task not in tasks: return None
    d=judge(task,open(p,'rb').read());d.pop('log',None)
    return {'variant':v,'task':task,'patch':p,**d}
if __name__=='__main__':
    if sys.argv[1]=='--all':
        ps=sorted(glob.glob(R+'/out/*/*/patch.diff'))
        with ThreadPoolExecutor(3) as e: rs=[r for r in e.map(one,ps) if r]
        with open(R+'/fair_results.jsonl','w') as f:
            for r in rs: f.write(json.dumps(r)+'\n');print(r['variant'],r['task'],f"{r['passed']}/{r['total']}",r['failed_names'],r.get('error',''))
    else:
        d=judge(sys.argv[1],open(sys.argv[2],'rb').read())
        if '-v' not in sys.argv: d.pop('log',None)
        print(json.dumps(d,indent=1))
