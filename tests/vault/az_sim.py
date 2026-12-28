# Microsoft's az program, with the network replaced by a small key vault in a file. Every command is parsed and sent by the real program.
# The vault answers in pages, asks for a sign-in first, and refuses to open a secret that is switched off, as Microsoft documents it.
import sys, os, json, re, io, base64, time, uuid
from urllib.parse import urlparse, parse_qs
import requests
from azure.core.credentials import AccessToken
STATE=os.environ['KVSTATE']; LOG=os.environ['KVLOG']
db=json.load(open(STATE))
class Cred:
    def get_token(self,*a,**k): return AccessToken('tok',int(time.time())+3600)
    def get_token_info(self,*a,**k):
        from azure.core.credentials import AccessTokenInfo
        return AccessTokenInfo('tok',int(time.time())+3600)
from azure.cli.core import _profile
SUB='00000000-0000-0000-0000-000000000001'
_profile.Profile.get_login_credentials=lambda self,*a,**k:(Cred(),SUB,'t')
_profile.Profile.get_raw_token=lambda self,*a,**k:(('Bearer','tok',{}),SUB,'t')
_profile.Profile.get_subscription=lambda self,*a,**k:{'id':SUB,'tenantId':'t','state':'Enabled','isDefault':True}
_profile.Profile.get_subscription_id=lambda self,*a,**k:SUB
def attrs(v): return {'enabled':v['on'],'created':v['t'],'updated':v['t'],'recoveryLevel':'Recoverable+Purgeable'}
def reply(req,code,body,h={}):
    r=requests.Response(); r.status_code=code; r.reason='x'; r.url=req.url; r.request=req
    r.headers.update({'Content-Type':'application/json',**h}); r.raw=io.BytesIO(json.dumps(body).encode()); return r
def pol(i): 
    return {'id':'x','key_props':{'exportable':i.get('exp',True),'kty':'RSA','key_size':2048,'reuse_key':i.get('reuse',False)},'secret_props':{'contentType':'application/x-pkcs12'},'x509_props':{'subject':'CN=a','validity_months':12},'issuer':{'name':i.get('issuer','Self')}}
def send(self,req,**kw):
    u=urlparse(req.url); q=parse_qs(u.query); body=json.loads(req.body) if req.body else {}
    open(LOG,'a').write(f'{req.method} {u.netloc}{u.path} {json.dumps(body)}\n')
    if 'graph' in u.netloc: 
        if db.get('nograph'): return reply(req,403,{'error':{'code':'Authorization_RequestDenied','message':'no'}})
        return reply(req,200,{'value':db['apps']})
    if not u.netloc.endswith('vault.azure.net'): return reply(req,404,{'error':{'code':'x','message':u.netloc}})
    if 'Authorization' not in req.headers:
        return reply(req,401,{},{'WWW-Authenticate':'Bearer authorization="https://login.windows.net/00000000-0000-0000-0000-000000000009", resource="https://vault.azure.net"'})
    base='https://'+u.netloc; p=[x for x in u.path.split('/') if x]
    if u.path in db.get('deny',[]): return reply(req,403,{'error':{'code':'Forbidden','message':'no','innererror':{'code':'ForbiddenByRbac'}}})
    kind=p[0]
    if kind.startswith('deleted'):
        k=kind[7:]; return reply(req,200,{'value':[{('kid' if k=='keys' else 'id'):f'{base}/{k}/{n}','recoveryId':f'{base}/deleted{k}/{n}','deletedDate':1,'scheduledPurgeDate':2,'attributes':{'enabled':True,'created':1,'updated':1}} for n in db['deleted'][k]]})
    items=db[kind]; idk='kid' if kind=='keys' else 'id'
    def row(n,v): return {idk:f"{base}/{kind}/{n}/{v['v']}",'attributes':attrs(v),**({'contentType':v['ct']} if v.get('ct') else {}),**({'x5t':'AAAA'} if kind=='certificates' else {})}
    def full(n,v):
        r=row(n,v)
        if kind=='secrets': r['value']=v['val']
        if kind=='certificates': r.update(x5t=v['x5t'],policy=pol(items[n]),cer='MAA=',sid=f'{base}/secrets/{n}/{v["v"]}',kid=f'{base}/keys/{n}/{v["v"]}')
        if kind=='keys': r={'key':{'kid':r['kid'],'kty':'RSA','n':'AAAA','e':'AQAB'},'attributes':r['attributes']}
        return r
    save=lambda: json.dump(db,open(STATE,'w'))
    if len(p)==1:
        vals=[{**row(n,i['vs'][-1]),idk:f'{base}/{kind}/{n}'} for n,i in items.items()]
        if kind=='secrets': vals+=[{'id':f'{base}/secrets/{n}','managed':True,'contentType':'application/x-pkcs12','attributes':attrs(i['vs'][-1])} for n,i in db['certificates'].items()]
        if kind=='keys': vals+=[{'kid':f'{base}/keys/{n}','managed':True,'attributes':attrs(i['vs'][-1])} for n,i in db['certificates'].items()]
        s=int(q.get('skip',['0'])[0]); N=25 # pages, as in the real service
        return reply(req,200,{'value':vals[s:s+N],'nextLink':f'{base}/{kind}?api-version=7.4&skip={s+N}' if s+N<len(vals) else None})
    n=p[1]
    if n not in items and not (req.method=='PUT'): return reply(req,404,{'error':{'code':'SecretNotFound','message':'no'}})
    if len(p)==3 and p[2]=='versions': return reply(req,200,{'value':[row(n,v) for v in items[n]['vs']]})
    if len(p)==3 and p[2]=='policy': return reply(req,200,pol(items[n]))
    if len(p)==3 and p[2]=='pending': return reply(req,200,{'id':f'{base}/certificates/{n}/pending','issuer':{'name':'Self'},'status':'completed','target':f'{base}/certificates/{n}'})
    if len(p)==3 and p[2] in('create','rotate'):
        items[n]['vs'].append({'v':uuid.uuid4().hex,'on':True,'t':int(time.time()),'x5t':'AAAA'})
        if p[2]=='create': items[n]['reuse']=body['policy']['key_props']['reuse_key']
        save()
        return reply(req,202 if p[2]=='create' else 200,{'id':f'{base}/certificates/{n}/pending','issuer':{'name':'Self'},'status':'completed'} if p[2]=='create' else full(n,items[n]['vs'][-1]))
    if req.method=='PUT':
        items.setdefault(n,{'vs':[]})['vs'].append({'v':uuid.uuid4().hex,'on':True,'t':int(time.time()),'val':body['value']}); save(); return reply(req,200,full(n,items[n]['vs'][-1]))
    v=next(x for x in items[n]['vs'] if x['v']==p[2]) if len(p)==3 else items[n]['vs'][-1]
    if req.method=='PATCH':
        if n in db.get('nopatch',[]): return reply(req,403,{'error':{'code':'Forbidden','message':'no'}})
        v['on']=body['attributes']['enabled']; save(); return reply(req,200,row(n,v))
    if kind=='secrets' and not v['on']: return reply(req,403,{'error':{'code':'Forbidden','message':'disabled','innererror':{'code':'SecretDisabled'}}})
    return reply(req,200,full(n,v))
requests.Session.send=send
sys.argv[0]='az'
import azure.cli.__main__
