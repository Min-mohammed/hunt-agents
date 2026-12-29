# Runs the scripts of content/27a-s22.md with Microsoft's own az program against a made-up data factory. See README.md
import copy, glob, json, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); PY = os.environ.get('AZ_PYTHON', sys.executable); ROOT = tempfile.mkdtemp(prefix='factory-'); os.mkdir(ROOT + '/bin')
def tool(n, t): open(f'{ROOT}/bin/{n}', 'w').write(t); os.chmod(f'{ROOT}/bin/{n}', 0o755)
tool('az', f'#!/bin/sh\nexec "{PY}" -W ignore "{HERE}/az_sim.py" "$@"\n'); tool('sleep', '#!/bin/sh\n')
md = open(HERE + '/../../content/27a-s22.md', encoding='utf-8').read()
S = dict(re.findall(r'^```azurecli [^\n]*title="([^"]+)"\n(.*?)^```$', md, re.S | re.M))
def pick(s): return next(b for t, b in S.items() if t.startswith(s))
SAVE, STOP, START, NODE, KEYS = map(pick, ('Save one', 'Stop the', 'Start one', 'Remove a', 'Renew both'))
ID = '/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg/providers/Microsoft.DataFactory/factories/adf-prod'
trig = lambda n, on, p: {'name': n, 'properties': {'type': 'ScheduleTrigger', 'runtimeState': 'Started' if on else 'Stopped', 'pipelines': [{'pipelineReference': {'referenceName': p}}]}}
link = lambda n, t, **k: {'name': n, 'properties': {'type': t, 'typeProperties': k}}
run_ = lambda i, p, s, by='nightly': {'runId': i, 'pipelineName': p, 'status': s, 'runStart': f'2026-12-2{i[-1]}T01:00:00Z', 'invokedBy': {'name': by}}
BASE = {'id': ID, 'factory': {'id': ID, 'name': 'adf-prod', 'identity': {'type': 'SystemAssigned,UserAssigned', 'principalId': 'pid-1', 'userAssignedIdentities': {'/x/uami': {'principalId': 'pid-2'}}},
        'properties': {'publicNetworkAccess': 'Enabled', 'repoConfiguration': {'accountName': 'contoso', 'repositoryName': 'adf', 'collaborationBranch': 'main'}}},
 'pipelines': [{'name': 'nightly load', 'properties': {'activities': [{'type': 'WebActivity', 'typeProperties': {'url': 'https://hooks.evil.example/x'}}]}}, {'name': 'p2', 'properties': {}}, {'name': 'p3', 'properties': {'a': 'https://user:pw@late.example/x'}}],
 'linkedservices': [link('blob', 'AzureBlobStorage', connectionString={'type': 'SecureString', 'value': '**********'}, encryptedCredential='e'), link('sql', 'SqlServer', connectionString='Data Source=tcp:db01.corp.local,1433;User ID=app', password={'type': 'AzureKeyVaultSecret', 'secretName': 's'}),
                    link('lake', 'AzureBlobFS', url='https://lake1.dfs.core.windows.net'), link('files', 'SftpServer', host='sftp.unknown.example')],
 'datasets': [], 'dataflows': [], 'credentials': [], 'triggers': [trig('t one', True, 'nightly load'), trig('t2', False, 'p2'), trig('t3', True, 'p3')],
 'integrationRuntimes': [{'name': 'cloud', 'properties': {'type': 'Managed'}}, {'name': 'shir 1', 'properties': {'type': 'SelfHosted'}, 'nodes': [{'nodeName': 'n1', 'machineName': 'SRV-DATA', 'registerTime': '2025-01-01', 'status': 'Online'}, {'nodeName': 'n2', 'machineName': 'KALI', 'registerTime': '2026-12-20', 'status': 'Online'}]},
                         {'name': 'linked', 'properties': {'type': 'SelfHosted', 'typeProperties': {'linkedInfo': {'resourceId': '/other'}}}}],
 'adfcdcs': [{'name': 'cdc1', 'properties': {'status': 'Running'}}, {'name': 'cdc2', 'properties': {'status': 'Stopped'}}],
 'runs': [run_('r1', 'nightly load', 'Succeeded'), run_('r2', 'nightly load', 'InProgress'), run_('r3', 'p2', 'Queued', 'Manual'), run_('r4', 'p3', 'InProgress')]}
def go(script, change=None, yes=False, d=None, files=None, id=ID):
    db = d or copy.deepcopy(BASE); (change or (lambda x: 0))(db); D = tempfile.mkdtemp(dir=ROOT); json.dump(db, open(D + '/db.json', 'w')); open(D + '/calls', 'w')
    for n, t in (files or {}).items(): open(f'{D}/{n}', 'w').write(t)
    s = script.replace('<factory-id>', id).replace('<runtime>', 'shir 1').replace('<server>', 'n2').replace('<line-from-the-file>', 'triggers/t3')
    if yes: assert 'RUN=no' in s; s = s.replace('RUN=no', 'RUN=yes', 1)
    r = subprocess.run(['bash', '-c', s], cwd=D, text=True, capture_output=True, stdin=subprocess.DEVNULL, env={**os.environ, 'PATH': ROOT + '/bin:' + os.environ['PATH'], 'FACTORY': D + '/db.json', 'CALLS': D + '/calls', 'AZURE_CORE_COLLECT_TELEMETRY': 'no', 'AZURE_CONFIG_DIR': D + '/cfg'})
    return type('R', (), {'out': r.stdout + r.stderr, 'calls': open(D + '/calls').read(), 'db': json.load(open(D + '/db.json')), 'dir': D, 'read': lambda self, p: open(glob.glob(f'{D}/{p}')[0]).read()})()
def put(k, v): return lambda d: d.update({k: v})
bad = n = 0
def ok(c, t, i=''):
    global bad, n; n += 1; bad += not c; print('  ok  ' if c else '  FAIL', t, '' if c else str(i)[:3000])
writes = lambda r: [l for l in r.calls.splitlines() if not l.startswith('GET ') and '/queryPipelineRuns ' not in l and '/getStatus ' not in l]
J = {
 'save': (SAVE,), 'save refused': (SAVE, put('deny', ['GET/linkedservices'])), 'save second page': (SAVE, put('denySecond', ['pipelines'])), 'save runs refused': (SAVE, put('deny', ['POST/queryPipelineRuns'])), 'save status refused': (SAVE, put('deny', ['POST/integrationRuntimes'])),
 'save nothing': (SAVE, put('deny', ['GET'])), 'save empty': (SAVE, lambda d: d.update({k: [] for k in ('pipelines', 'linkedservices', 'triggers', 'integrationRuntimes', 'adfcdcs', 'runs')}, factory={'id': ID, 'properties': {}})),
 'stop practice': (STOP,), 'stop': (STOP, None, True), 'stop run lives on': (STOP, lambda d: d['runs'][3].update(stubborn=1), True), 'stop trigger back on': (STOP, lambda d: d['triggers'][2].update(stubborn=1), True),
 'stop refused': (STOP, put('deny', ['POST/triggers/t3']), True), 'stop list refused': (STOP, put('denySecond', ['triggers']), True), 'stop runs refused': (STOP, put('denySecond', ['queryPipelineRuns']), True), 'stop cdc unread': (STOP, put('deny', ['GET/adfcdcs/cdc1/status']), True),
 'stop quiet': (STOP, lambda d: d.update(triggers=[], adfcdcs=[], runs=[]), True), 'stop practice unread': (STOP, put('deny', ['GET/triggers'])),
 'start': (START, lambda d: d['triggers'][2]['properties'].update(runtimeState='Stopped')), 'node': (NODE,),
 'keys practice': (KEYS,), 'keys': (KEYS, None, True), 'keys refused': (KEYS, put('deny', ['POST/integrationRuntimes']), True), 'keys patch refused': (KEYS, put('deny', ['PATCH']), True), 'keys unread': (KEYS, put('deny', ['GET/integrationRuntimes']), True),
 'keys closed': (KEYS, lambda d: d['factory']['properties'].update(publicNetworkAccess='Disabled'), True), 'keys not set': (KEYS, lambda d: d['factory']['properties'].pop('publicNetworkAccess'), True)}
with ThreadPoolExecutor(int(os.environ.get('J', os.cpu_count() or 2))) as ex:
    F = {k: ex.submit(go, *v) for k, v in J.items()}
    X = {k: ex.submit(go, s, None, False, None, None, '<factory-id>') for k, s in (('save', SAVE), ('stop', STOP), ('keys', KEYS))}
    again = ex.submit(go, KEYS, lambda d: 0, True, None, {'public-access-adf-prod.txt': 'Enabled\n'})
    R = {k: f.result() for k, f in F.items()}; X = {k: f.result() for k, f in X.items()}; again = again.result()
r = R['save']; o = r.out
ok(not writes(r), 'save: only reads', r.calls)
for t in ('its own identity: pid-1', 'added identity: pid-2 /x/uami', 'contoso/adf, branch main', 'blob | AzureBlobStorage | in the factory or its runtime | Azure runtime', 'sql | SqlServer | in a key vault', 'lake | AzureBlobFS | none seen', 'shir 1 | SRV-DATA | registered 2025-01-01 | Online', 'shir 1 | KALI',
          'trigger t one | ScheduleTrigger | starts nightly load', 'trigger t3', 'change capture cdc1 | Running', 'hooks.evil.example | pipelines nightly load', 'late.example | pipelines p3', 'db01.corp.local | linkedservices sql', 'lake1.dfs.core.windows.net', 'sftp.unknown.example | linkedservices files',
          'nightly load | 2 runs | first 2026-12-21T01:00:00Z | last 2026-12-22T01:00:00Z', 'started by Manual', 'saved in the folder factory-adf-prod-'): ok(t in o, 'save: says ' + t, o)
ok('trigger t2' not in o and 'pw' not in o and 'rror' not in o and 'NOT READ' not in o, 'save: nothing more than that', o)
ok(len(r.read('factory-*/runs.jsonl').splitlines()) == 4 and len(r.read('factory-*/pipelines.jsonl').splitlines()) == 3, 'save: every page is in the files')
for k, t in (('save refused', 'NOT READ  linkedservices'), ('save second page', 'NOT READ  pipelines'), ('save runs refused', 'NOT READ  the runs'), ('save status refused', 'NOT READ  the servers of shir 1')): ok(t in R[k].out and 'NOT COMPLETE' in R[k].out and 'saved in the folder' not in R[k].out, k + ': says so', R[k].out)
ok('STOPPED: could not read the factory' in R['save nothing'].out, 'save: stops when it may not read', R['save nothing'].out)
ok('saved in the folder' in R['save empty'].out and 'rror' not in R['save empty'].out, 'save: an empty factory', R['save empty'].out)
for k, x in X.items(): ok(x.out.startswith('STOPPED') and not x.calls, k + ': stops without an ID', x.out)
r = R['stop practice']; ok(not writes(r) and 'PRACTICE RUN' in r.out and r.out.count('would do') == 6 and 'done:' not in r.out and not glob.glob(r.dir + '/stopped*'), 'stop: the practice run changes nothing', r.out + r.calls)
r = R['stop']; ok(all(t['properties']['runtimeState'] == 'Stopped' for t in r.db['triggers']) and all(c['properties']['status'] == 'Stopped' for c in r.db['adfcdcs']) and [x['status'] for x in r.db['runs']] == ['Succeeded'] + ['Cancelled'] * 3, 'stop: everything is stopped', r.db)
ok(r.read('stopped-*').split('\n') == ['triggers/t one', 'triggers/t3', 'adfcdcs/cdc1', ''] and 'Nothing runs any more' in r.out and 'rror' not in r.out, 'stop: says so, and keeps the way back', r.out)
for k, t in (('stop run lives on', 'STILL RUNNING'), ('stop trigger back on', 'STILL SWITCHED ON'), ('stop refused', 'FAILED: stop trigger t3'), ('stop list refused', 'could not read every trigger'), ('stop runs refused', 'could not read every run'), ('stop cdc unread', 'state of change capture cdc1')):
    ok(t in R[k].out and 'NOT FINISHED' in R[k].out and 'Nothing runs' not in R[k].out, k + ': says so', R[k].out)
ok(R['stop list refused'].db['triggers'][0]['properties']['runtimeState'] == 'Stopped', 'stop: what it could read of a list is still stopped', R['stop list refused'].out)
ok(sum(x['status'] == 'Cancelled' for x in R['stop runs refused'].db['runs']) == 2, 'stop: the runs it could read are still cancelled', R['stop runs refused'].out)
ok('triggers/t3' not in R['stop refused'].read('stopped-*'), 'stop: a trigger that failed is not in the way back')
ok('Nothing runs any more' in R['stop quiet'].out and not writes(R['stop quiet']), 'stop: nothing to do', R['stop quiet'].out); ok('NOT COMPLETE' in R['stop practice unread'].out, 'stop: a practice run that missed something', R['stop practice unread'].out)
ok(R['start'].db['triggers'][2]['properties']['runtimeState'] == 'Started', 'start: the line from the file works', R['start'].out); ok([x['nodeName'] for x in R['node'].db['integrationRuntimes'][1]['nodes']] == ['n1'], 'node: one server removed', R['node'].out)
r = R['keys practice']; ok(not writes(r) and r.out.count('would do: renew') == 2 and 'SKIPPED linked' in r.out and 'It is: Enabled' in r.out and 'PRACTICE RUN' in r.out, 'keys: the practice run changes nothing', r.out)
r = R['keys']; ok(sum('regenerateAuthKey' in l for l in writes(r)) == 2 and all('shir 1' in l or l.startswith('PATCH') for l in writes(r)) and r.db['factory']['properties']['publicNetworkAccess'] == 'Disabled' and r.db['factory']['properties']['repoConfiguration'], 'keys: both renewed, public side closed', r.calls)
ok('LEAK' not in r.out and 'finished, nothing failed' in r.out and r.read('public-access*') == 'Enabled\n', 'keys: never shown, and the old setting is kept', r.out)
ok(R['keys refused'].out.count('FAILED: authKey') == 2 and 'NOT FINISHED: 2' in R['keys refused'].out, 'keys: refused', R['keys refused'].out); ok('public access is still Enabled' in R['keys patch refused'].out and 'NOT FINISHED' in R['keys patch refused'].out, 'keys: closing refused', R['keys patch refused'].out)
ok('could not read every runtime' in R['keys unread'].out and 'NOT FINISHED' in R['keys unread'].out, 'keys: list refused', R['keys unread'].out)
ok('off already' in R['keys closed'].out and not any(l.startswith('PATCH') for l in writes(R['keys closed'])), 'keys: closed before', R['keys closed'].out); ok(R['keys not set'].read('public-access*') == 'not set\n', 'keys: a setting that was never made', R['keys not set'].out)
ok(again.read('public-access*') == 'Enabled\n', 'keys: a second run keeps the first way back')
print(f'\n{bad} of {n} FAILED' if bad else f'\nall {n} passed'); sys.exit(bad > 0)
