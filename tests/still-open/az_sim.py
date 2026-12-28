# Microsoft's az program, with the network replaced by a small made-up tenant in a file. Every command is parsed and sent by the real program.
# The tenant answers in pages, and refuses what the test tells it to refuse.
import io, json, os, sys, time
from urllib.parse import parse_qs, unquote, urlparse
import requests
from azure.core.credentials import AccessToken, AccessTokenInfo
db = json.load(open(os.environ['TENANT'])); LOG = os.environ['CALLS']; SUB = '00000000-0000-0000-0000-000000000001'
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
    u = urlparse(req.url); q = parse_qs(u.query); path = unquote(u.path).removeprefix('/v1.0'); body = json.loads(req.body) if req.body else {}
    open(LOG, 'a').write(f'{req.method} {u.netloc} {path} {unquote(u.query)} {json.dumps(body)}\n')
    def reply(code, out):
        r = requests.Response(); r.status_code = code; r.reason = 'x'; r.url = req.url; r.request = req
        r.headers.update({'Content-Type': 'application/json'}); r.raw = io.BytesIO(json.dumps(out).encode()); return r
    if any(d in path for d in db.get('deny', [])): return reply(403, {'error': {'code': 'Forbidden', 'message': 'no'}})
    if path == '/directoryObjects/getByIds': return reply(200, {'value': [db['me']] if db.get('me') and db['me']['id'] in body['ids'] else []})
    if path.endswith('/getMemberGroups'): return reply(200, {'value': db.get('groups', [])})
    if path in db['one']: return reply(200, db['one'][path])
    rows = db['lists'].get(path)
    if path == '/applications' and "appId eq '" not in q.get('$filter', [''])[0]: return reply(400, {'error': {'code': 'BadRequest', 'message': 'filter'}})
    if 'principalId' not in json.dumps(rows) and rows is None: rows = []
    # Two in a page, so that every list needs a second one. The second can be refused
    at = int(q.get('skip', ['0'])[0])
    if at and path in db.get('denySecond', []): return reply(429, {'error': {'code': 'TooManyRequests', 'message': 'later'}})
    more = f"https://{u.netloc}{u.path}?{'&'.join(x for x in u.query.split('&') if not x.startswith('skip='))}&skip={at + 2}" if at + 2 < len(rows) else None
    return reply(200, {'value': rows[at:at + 2], **({('@odata.nextLink' if 'graph' in u.netloc else 'nextLink'): more} if more else {})})
requests.Session.send = send
sys.argv[0] = 'az'
import azure.cli.__main__
