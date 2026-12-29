# Microsoft's az program, with the network replaced by one made-up data factory in a file. Every command is parsed and sent by the real program.
# The factory changes when it's told to, answers in pages of two, and refuses what the test tells it to refuse.
import fcntl, io, json, os, sys, time
from urllib.parse import parse_qs, unquote, urlparse
import requests
from azure.core.credentials import AccessToken, AccessTokenInfo
DB = os.environ['FACTORY']; LOG = os.environ['CALLS']; SUB = '00000000-0000-0000-0000-000000000001'
class Cred:
    def get_token(self, *a, **k): return AccessToken('tok', int(time.time()) + 3600)
    def get_token_info(self, *a, **k): return AccessTokenInfo('tok', int(time.time()) + 3600)
from azure.cli.core import _profile
P = _profile.Profile
P.get_login_credentials = lambda self, *a, **k: (Cred(), SUB, 't')
P.get_raw_token = lambda self, *a, **k: (('Bearer', 'tok', {}), SUB, 't')
P.get_subscription = lambda self, *a, **k: {'id': SUB, 'tenantId': 't', 'state': 'Enabled', 'isDefault': True}
P.get_subscription_id = lambda self, *a, **k: SUB
def send(self, req, **kw):
    u = urlparse(req.url); q = parse_qs(u.query); path = unquote(u.path); body = json.loads(req.body) if req.body else {}
    def reply(code, out=None):
        r = requests.Response(); r.status_code = code; r.reason = 'x'; r.url = req.url; r.request = req
        r.headers.update({'Content-Type': 'application/json'}); r.raw = io.BytesIO(b'' if out is None else json.dumps(out).encode()); return r
    if u.netloc != 'management.azure.com': return reply(200, {})
    open(LOG, 'a').write(f'{req.method} {path} {json.dumps(body)}\n')
    with open(DB, 'r+') as f:
        fcntl.flock(f, fcntl.LOCK_EX); db = json.load(f); root = db['id']
        def save(): f.seek(0); f.truncate(); json.dump(db, f)
        def pages(rows, at, name):
            if at and name in db.get('denySecond', []): return None
            return rows[at:at + 2], at + 2 if at + 2 < len(rows) else None
        no = lambda: reply(403, {'error': {'code': 'AuthorizationFailed', 'message': 'no'}})
        if q.get('api-version') != ['2018-06-01'] or not path.startswith(root): return reply(404, {'error': {'code': 'NotFound', 'message': path}})
        rest = path[len(root):].strip('/').split('/') if path != root else []
        if any('/'.join([req.method] + rest).startswith(d) for d in db.get('deny', [])): return no()
        if not rest:
            if req.method == 'PATCH': db['factory']['properties'].update(body['properties']); save()
            return reply(200, db['factory'])
        kind = rest[0]
        if kind == 'queryPipelineRuns':
            assert set(body) <= {'lastUpdatedAfter', 'lastUpdatedBefore', 'filters', 'continuationToken'} and body['lastUpdatedAfter'].endswith('Z') and body['lastUpdatedAfter'] < body['lastUpdatedBefore']
            want = next((x['values'] for x in body.get('filters', []) if x['operand'] == 'Status' and x['operator'] == 'In'), None)
            got = pages([r for r in db['runs'] if not want or r['status'] in want], int(body.get('continuationToken') or 0), kind)
            if not got: return no()
            return reply(200, {'value': got[0], **({'continuationToken': str(got[1])} if got[1] else {})})
        if kind == 'pipelineruns' and rest[2] == 'cancel':
            assert q.get('isRecursive') == ['true']
            for r in db['runs']:
                if r['runId'] == rest[1] and not r.get('stubborn'): r['status'] = 'Cancelled'
            save(); return reply(200)
        rows = db.get(kind)
        if rows is None: return reply(404, {'error': {'code': 'NotFound', 'message': path}})
        if len(rest) == 1:
            got = pages(rows, int(q.get('skip', ['0'])[0]), kind)
            if not got: return no()
            return reply(200, {'value': got[0], **({'nextLink': f'https://{u.netloc}{u.path}?api-version=2018-06-01&skip={got[1]}'} if got[1] else {})})
        it = next(r for r in rows if r['name'] == rest[1]); what = rest[2]
        if kind == 'triggers': it['properties']['runtimeState'] = {'stop': 'Stopped', 'start': 'Started'}[what] if not it.get('stubborn') else 'Started'; save(); return reply(200)
        if kind == 'adfcdcs':
            if what == 'status': return reply(200, it['properties']['status'])
            it['properties']['status'] = {'stop': 'Stopped', 'start': 'Running'}[what]; save(); return reply(200)
        if what == 'getStatus': return reply(200, {'name': it['name'], 'properties': {'type': 'SelfHosted', 'typeProperties': {'nodes': it.get('nodes', [])}}})
        if what == 'regenerateAuthKey': assert body['keyName'] in ('authKey1', 'authKey2'); return reply(200, {'authKey1': 'IR@LEAKLEAK', 'authKey2': 'IR@LEAKLEAK'})
        if what == 'nodes' and req.method == 'DELETE': it['nodes'] = [n for n in it['nodes'] if n['nodeName'] != rest[3]]; save(); return reply(200)
        raise AssertionError(req.method + ' ' + path)
requests.Session.send = send
sys.argv[0] = 'az'
import azure.cli.__main__
