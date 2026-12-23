"""Prepares tasks: the base code as a one-commit bare repo, the issue as it was before the fix, the hidden tests, and a judge image."""
import json,subprocess,re,os,sys,shutil
from concurrent.futures import ThreadPoolExecutor
HERE=os.path.dirname(os.path.abspath(__file__))
R=os.environ.get('FACTORY_BENCH') or os.path.expanduser('~/.cache/factory-bench')
PY="python3 -m pip install --quiet --break-system-packages -e . pytest"
T={
"executablebooks/markdown-it-py#439":("py",PY+" pytest-regressions linkify-it-py","python3 -m pytest -q {f}"),
"pydantic/pydantic-settings#1058":("py",PY+" pytest-mock pytest-examples pyyaml","python3 -m pytest -q {f}"),
"tox-dev/filelock#1178":("py",PY+" pytest-mock pytest-timeout pytest-asyncio virtualenv","python3 -m pytest -q {f}"),
"un33k/python-slugify#215":("py",PY+" text-unidecode","python3 -m pytest -q {f}"),
"expr-lang/expr#983":("go","go mod download","go test ./..."),
"expr-lang/expr#1024":("go","go mod download","go test ./..."),
"expr-lang/expr#945":("go","go mod download","go test ./..."),
"expr-lang/expr#1023":("go","go mod download","go test ./..."),
"unjs/h3#1731":("js","npm install --legacy-peer-deps --ignore-scripts","npx vitest run {f}"),
"unjs/h3#1703":("js","npm install --legacy-peer-deps --ignore-scripts","npx vitest run {f}"),
"labstack/echo#3269":("go","go mod download","go test . ./middleware/..."),
"labstack/echo#3256":("go","go mod download","go test ."),
"python-poetry/tomlkit#738":("py",PY+" pyyaml","python3 -m pytest -q {f}"),
"pypa/packaging#1531":("py",PY+" pretend hypothesis tomli_w","python3 -m pytest -q {f}"),
"pypa/packaging#1450":("py",PY+" pretend hypothesis tomli_w","python3 -m pytest -q {f}"),
"Delgan/loguru#1543":("py",PY+" freezegun colorama","python3 -m pytest -q {f}"),
"msiemens/tinydb#660":("py",PY+" pyyaml pytest-cov","python3 -m pytest -q {f}"),
"agronholm/anyio#1550":("py",PY+" trio hypothesis psutil trustme truststore blockbuster exceptiongroup pytest-mock","python3 -m pytest -q {f}"),
"dateutil/dateutil#1617":("py",PY+" hypothesis freezegun six","python3 -m pytest -q {f}"),
"lark-parser/lark#1613":("py",PY+" regex interegular","python3 -m pytest -q {f}"),
"pytest-dev/pluggy#799":("py",PY,"python3 -m pytest -q {f}"),
"tqdm/tqdm#1982":("py",PY+" pytest-asyncio pytest-timeout numpy","python3 -m pytest -q {f}"),
"markedjs/marked#4381":("js","npm ci || npm install","npm run build && node --test {f}"),
"immerjs/immer#1356":("js","yarn install --frozen-lockfile || npm install","npx vitest run {f}"),
"mrmlnc/fast-glob#504":("js","npm install && npm run compile","npm run compile && npx mocha {o}"),
"spf13/pflag#564":("go","go mod download","go test ./..."),
"urfave/cli#2575":("go","go mod download","go test ."),
"go-chi/chi#1189":("go","go mod download","go test ./..."),
"charmbracelet/lipgloss#708":("go","go mod download","go test ./..."),
"gin-gonic/gin#4819":("go","go mod download","go test ."),
}
def sh(*a,cwd=None,ok=True,inp=None):
    p=subprocess.run(a,cwd=cwd,capture_output=True,input=inp)
    if ok and p.returncode: raise RuntimeError(f"{a[:4]}: {p.stderr.decode()[-600:]}")
    return p
def name(k): return re.sub(r'[^a-z0-9]+','-',k.lower())
def prep(k):
    repo,n=k.split('#');lang,inst,test=T[k];d=f"{R}/tasks/{name(k)}"
    if os.path.exists(d+"/ok"): return k,"ready"
    shutil.rmtree(d,ignore_errors=True);os.makedirs(d)
    pr=json.loads(sh('gh','pr','view',n,'-R',repo,'--json','mergeCommit,createdAt,files,closingIssuesReferences').stdout)
    ino=str(pr['closingIssuesReferences'][0]['number']);irepo=repo
    i=json.loads(sh('gh','issue','view',ino,'-R',irepo,'--json','number,title,state,author,body,comments').stdout)
    i['state']='OPEN';i['closedByPullRequestsReferences']=[]
    i['comments']=[{'author':c['author'],'authorAssociation':c['authorAssociation'],'body':c['body']} for c in i['comments'] if c['createdAt']<pr['createdAt']]
    m=pr['mergeCommit']['oid']
    sh('git','init','-q',d+'/up');sh('git','fetch','-q','--depth=2',f'https://github.com/{repo}.git',m,cwd=d+'/up')
    fs=sh('git','diff','--name-only',m+'^',m,cwd=d+'/up').stdout.decode().split()
    tests=[f for f in fs if re.search(r'test|spec',f,re.I)]
    sh('git','checkout','-q',m+'^',cwd=d+'/up');shutil.copytree(d+'/up',d+'/base',ignore=shutil.ignore_patterns('.git'),symlinks=True)
    sh('git','checkout','-q',m,cwd=d+'/up')
    gold=sh('git','diff','--binary',m+'^',m,cwd=d+'/up').stdout;open(d+'/gold.diff','wb').write(gold)
    os.makedirs(d+'/hidden')
    for f in tests:
        if os.path.exists(f"{d}/up/{f}"):
            os.makedirs(os.path.dirname(f"{d}/hidden/{f}"),exist_ok=True);shutil.copy(f"{d}/up/{f}",f"{d}/hidden/{f}")
    b=d+'/base';g=['git','-c','user.name=t','-c','user.email=t@example.com']
    sh('git','init','-q','-b','main',b);sh('git','add','-A','-f',cwd=b);sh(*g,'commit','-qm','Start',cwd=b)
    v=sh('gh','api',f'repos/{repo}/tags?per_page=1','--jq','.[0].name',ok=False).stdout.decode().strip()
    if v and lang=='py': sh(*g,'tag',v,cwd=b)
    sh('git','clone','-q','--bare',b,f"{d}/git/{repo}.git")
    json.dump({'issue':{ino:i},'pr':{}},open(d+'/gh.json','w'))
    run=[f for f in tests if re.search(r'(test_.*|_test)\.py$|\.(test|spec)\.[jt]sx?$|/__tests__/.*\.[jt]sx?$|_test\.go$|^test/unit/.*\.js$',f)]
    out=[re.sub(r'^src/(.*)\.ts$',r'out/\1.js',f) for f in run]
    t=test.format(f=' '.join(run),o=' '.join(out))
    c='judge-'+name(k);img='localhost/'+c
    sh('podman','rm','-f','-t0',c,ok=False)
    sh('podman','run','-d','--name',c,'--label','eval=1','--memory=4g','localhost/factory-box','sleep','infinity')
    try:
        sh('podman','cp',b+'/.',c+':/work')
        p=sh('podman','exec','-w','/work',c,'timeout','500','bash','-c',inst,ok=False)
        log=p.stdout[-1500:]+p.stderr[-1500:]
        sh('podman','commit','-q',c,img)
    finally: sh('podman','rm','-f','-t0',c,ok=False)
    json.dump({'key':k,'repo':repo,'issue':ino,'lang':lang,'tests':tests,'test':t,'image':img},open(d+'/task.json','w'))
    a=judge(d,b'');z=judge(d,open(d+'/gold.diff','rb').read())
    good=(not a[0]) and z[0]
    if good: open(d+'/ok','w').write('ok')
    return k,f"base={'pass' if a[0] else 'fail'} gold={'pass' if z[0] else 'fail'} {'OK' if good else 'BAD '+(log.decode()[-300:] if not z[0] else '')+z[1][-500:]}"
def judge(d,patch):
    """Applies a patch to the base, puts the hidden tests over it, and runs them with no network."""
    t=json.load(open(d+'/task.json'))
    p=sh('podman','run','-d','--label','eval=1','--network=none','--memory=4g',t['image'],'sleep','900');c=p.stdout.decode().strip()
    try:
        if patch.strip():
            r=subprocess.run(['podman','exec','-i','-w','/work',c,'git','apply','--whitespace=nowarn','-'],input=patch,capture_output=True)
            if r.returncode: return False,'patch does not apply: '+r.stderr.decode()[-300:]
        sh('podman','cp',d+'/hidden/.',c+':/work')
        r=sh('podman','exec','-w','/work',c,'timeout','240','bash','-c',t['test'],ok=False)
        return r.returncode==0,(r.stdout+r.stderr).decode(errors='replace')[-2500:]
    finally: sh('podman','rm','-f','-t0',c,ok=False)
if __name__=='__main__':
    ks=[k for k in T if not sys.argv[1:] or any(a in k for a in sys.argv[1:])]
    def go(k):
        try: return prep(k)
        except Exception as e: return k,'ERROR '+str(e)[-500:]
    with ThreadPoolExecutor(3) as p:
        for k,s in p.map(go,ks): print('##',k,s,flush=True)
