# Runs the scripts of the page about key vaults with Microsoft's own az program against a simulated vault. See README.md
import base64, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); PY = os.environ.get('AZ_PYTHON', sys.executable)
ROOT = tempfile.mkdtemp(prefix='vault-'); os.mkdir(ROOT + '/bin')
open(ROOT + '/bin/az', 'w').write(f'#!/bin/sh\nexec "{PY}" -W ignore "{HERE}/az_sim.py" "$@"\n'); os.chmod(ROOT + '/bin/az', 0o755)
md = open(HERE + '/../../content/30d-vault.md', encoding='utf-8').read()
S={t:b.replace('{{KV}}','kv-app') for t,b in re.findall(r'^```azurecli [^\n]*title="([^"]+)"\n(.*?)^```$',md,re.S|re.M)}
def pick(s): return next(b for t,b in S.items() if t.startswith(s))
OLD=1766000000
def v(val=None,on=True,t=OLD,**k): return {'v':hashlib.md5(f'{val}{t}{on}{k}'.encode()).hexdigest(),'on':on,'t':t,'val':val,**k}
L='LEAKLEAKLEAK'
thumb=bytes(range(20)); x5t=base64.urlsafe_b64encode(thumb).decode().rstrip('=')
vals={
 'storage':f'DefaultEndpointsProtocol=https;AccountName=stprod;AccountKey={L}==;EndpointSuffix=core.windows.net',
 'cosmos':f'AccountEndpoint=https://cos1.documents.azure.com:443/;AccountKey={L}==;',
 'bus':f'Endpoint=sb://bus1.servicebus.windows.net/;SharedAccessKeyName=Root;SharedAccessKey={L}=',
 'sas':f'https://stprod.blob.core.windows.net/c?sv=2024&se=2027-01-31T00:00:00Z&sig={L}%3D',
 'gh':'ghp_'+L+L, 'ghurl':f'https://ghp_{L}{L}:x-oauth-basic@github.com/a/b',
 'pg':f'postgres://app:p@{L}/x@db1.postgres.database.azure.com:5432/prod','redis':f'rediss://:{L}@r1.redis.cache.windows.net:6380',
 'pgtoken':f'postgres://{L}@db9',
 'sql':f'Server=tcp:sql1.database.windows.net,1433;Database=d;User ID=appuser;Password={L};Encrypt=True;',
 'sql2':f'Data Source=sql2;Initial Catalog=d;Uid=u2;Pwd={L}',
 'app':'abc8Q~'+(L*3)[:34],'app2':'zzz8Q~'+(L*3)[:34],
 'aws':json.dumps({'id':'AKIAABCDEFGHIJKLMNOP','secret':L}),
 'gcp':json.dumps({'type':'service_account','private_key':'-----BEGIN PRIVATE KEY-----\n'+L,'client_email':'a@p.iam.gserviceaccount.com'},indent=1),
 'ssh':'-----BEGIN OPENSSH PRIVATE KEY-----\n'+L,'jwt':'eyJhbGciOi'+L+'.a.b','ai':'sk-ant-'+L,
 'rawkey':'A'*86+'==','plain':L+' p\x1b[31mw','empty-ish':' ','evil':f'Server=\x1b[31mred\tx;Password={L}','multi':'a\nb'+L}
def world():
    d={'secrets':{n:{'vs':[v(x,ct='text/plain' if n=='sql' else None)]} for n,x in vals.items()},
     'certificates':{'web':{'vs':[v(x5t=x5t)],'reuse':True},'locked':{'exp':False,'vs':[v(x5t='AAAAAAAAAAAAAAAAAAAAAAAAAAA')]},'pub':{'issuer':'Unknown','vs':[v(x5t='BBBBBBBBBBBBBBBBBBBBBBBBBBB')]}},
     'keys':{'cmk':{'vs':[v('k')]}},'deleted':{'secrets':['oldpw'],'certificates':[],'keys':[]},
     'apps':[{'displayName':"Pay's app",'appId':'11','id':'o1','passwordCredentials':[{'hint':'abc','keyId':'1'}],'keyCredentials':[]},{'displayName':'CertApp','appId':'22','id':'o2','passwordCredentials':[],'keyCredentials':[{'customKeyIdentifier':base64.b64encode(thumb).decode(),'keyId':'2'}]},{'displayName':'HexApp','appId':'33','id':'o3','passwordCredentials':[{'hint':None}],'keyCredentials':[{'customKeyIdentifier':thumb.hex().upper(),'keyId':'3'},{'customKeyIdentifier':None}]}]}
    d['secrets']['storage']['vs'].insert(0,v('older',on=False,t=OLD-999)); return d
n=0;bad=0
def ok(c,t,i=''):
    global n,bad; n+=1
    if not c: bad+=1
    print('ok  ' if c else 'FAIL',t,'' if c else str(i)[-1800:])
def box(name,d):
    D=f'{ROOT}/{name}'; os.makedirs(D, exist_ok=True); shutil.rmtree(D); os.makedirs(D); json.dump(d,open(D+'/s.json','w')); return D
def run(D,s,inp=''):
    env={**os.environ,'PATH':ROOT+'/bin:'+os.environ['PATH'],'KVSTATE':D+'/s.json','KVLOG':D+'/log','AZURE_CORE_COLLECT_TELEMETRY':'no','AZURE_CORE_ONLY_SHOW_ERRORS':'true'}
    r=subprocess.run(['bash','-c',s],cwd=D,env=env,input=inp,text=True,capture_output=True); return r.stdout+r.stderr
def db(D): return json.load(open(D+'/s.json'))
def writes(D): return [l for l in open(D+'/log') if l[:3] in('PUT','POS','PAT','DEL')]

def look():
    D=box('a',world()); o=run(D,pick('List everything'))
    ok('29 versions saved' in o,'every version, and what was deleted, is listed',o); ok(o.count('its key can')==3 and "locked" in o,'export note',o); ok('oldpw' in o and 'deleted' in o,'deleted shown'); ok(not writes(D),'read only')
    ok(not any('/secrets/' in l and not l.rstrip(' {}\n').endswith('versions') for l in open(D+'/log')),'opens no secret',open(D+'/log').read())
    o=run(D,pick('Say what'))
    f=[x for x in os.listdir(D) if 'opens' in x][0]; allo=o+open(D+'/'+f).read()
    ok('LEAK' not in allo and '\x1b' not in allo and 'AAAAAAAA' not in allo,'no value shown',allo); ok(not writes(D),'read only')
    for w in ["Pay's app (11)",'CertApp (22), HexApp (33)','no app in this tenant','stprod','user appuser on tcp:sql1','user app on db1.postgres','user ? on ?','AKIAABCD','a@p.iam','ends 2027-01-31','policy Root','saved in']: ok(w in o,w)

def switch_off():
    s=pick('Switch off every')
    D=box('b',world()); o=run(D,s); ok('STOPPED: put in the time' in o,'needs time',o)
    cut=OLD+1000; T=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime(cut)); s=s.replace('<YYYY-MM-DDTHH:MM:SSZ>',T)
    ok('future' in run(D,s.replace(T,'2099-01-01T00:00:00Z')),'future')
    d=world(); keep={k:d['secrets'][k] for k in('sql','app','storage')}; d['secrets']=keep
    d['secrets']['sql']['vs'].append(v('new',t=cut+50)); d['secrets']['storage']['vs'].append(v('new',t=cut+50)); d['secrets']['app']['vs'].append(v('newoff',on=False,t=cut+50)); d['certificates']['web']['vs'].append(v(x5t='CCCCCCCCCCCCCCCCCCCCCCCCCCC',t=cut+50))
    D=box('b',d); o=run(D,s); ok('Practice run. 3 versions' in o and '3 not replaced yet, 0 failed' in o and not writes(D),'practice',o)
    y=s.replace('RUN=no','RUN=yes'); o=run(D,y); w=db(D)
    ok([x['on'] for x in w['secrets']['sql']['vs']]==[False,True] and [x['on'] for x in w['secrets']['storage']['vs']]==[False,False,True] and w['secrets']['app']['vs'][0]['on'] and [x['on'] for x in w['certificates']['web']['vs']]==[False,True] and w['keys']['cmk']['vs'][0]['on'],'exactly the replaced',o)
    o=run(D,y); ok('0 versions switched off' in o,'second run',o)
    o=run(D,pick('Undo')); w=db(D); ok(w['secrets']['sql']['vs'][0]['on'] and w['secrets']['storage']['vs'][1]['on'] and not w['secrets']['storage']['vs'][0]['on'],'undo exact',o)
    d['nopatch']=['sql']; D=box('b2',d); o=run(D,y); ok('FAILED  secret sql' in o and '1 failed' in o,'refused is told',o)
    ok("STOPPED" in run(box('b3',d),pick('Undo')),'undo without list')

def replace():
    s=pick('Store the new').replace('<secret-name>','sql'); val='p"a$$\'s\\ w;=ü'
    D=box('c',world()); o=run(D,s,val+'\n'); ok(db(D)['secrets']['sql']['vs'][-1]['val']==val and 'stored' in o and val not in o,'value stored exactly',(o,db(D)['secrets']['sql']['vs'][-1]))
    ok('STOPPED' in run(D,s,'\n'),'empty')
    c=pick('Make a new version with').replace('<certificate-name>','web'); o=run(D,c); w=db(D)['certificates']['web']; ok('new version from Self' in o and len(w['vs'])==2 and w['reuse'] is False,'cert new key',o)
    o=run(D,c.replace('"web"','"pub"')); ok('STOPPED' in o and len(db(D)['certificates']['pub']['vs'])==1,'unknown issuer',o)
    o=run(D,pick('Does this').replace('<certificate-name>','web')); ok('"keepsOldKey": false' in o and '"issuer": "Self"' in o,'cert read',o)
    o=run(D,pick('Make a new version of a key').replace('<key-name>','cmk')); ok('/keys/cmk/' in o and len(db(D)['keys']['cmk']['vs'])==2,'key rotate',o)
    d=world(); d['secrets']={'sql':d['secrets']['sql']}; d['nograph']=1; d['deny']=['/keys','/deletedsecrets']; D=box('c2',d); o=run(D,pick('List every')); ok('NOT COMPLETE. 2 parts' in o,'gaps told',o)
    o=run(D,pick('Say what')); ok('FAILED: could not read your apps' in o and 'NOT COMPLETE' in o,'no graph',o); ok('no app signs in' not in o and 'your apps could not be read' in o,'an unread list of apps is not an empty one',o)
    ok('STOPPED: no list' in run(box('c3',d),pick('Say what')),'needs the list')

with ThreadPoolExecutor(3) as ex:
    for f in [ex.submit(t) for t in (look, switch_off, replace)]: f.result()
shutil.rmtree(ROOT)
print(f'{bad} of {n} FAILED' if bad else f'all {n} passed'); sys.exit(bad > 0)
