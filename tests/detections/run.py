"""Runs every rule in detections/ on query engines, against made-up logs: planted attacks, near misses and ordinary work.

  docker run -d -e ACCEPT_EULA=Y -m 4G -p 8080:8080 mcr.microsoft.com/azuredataexplorer/kustainer-linux:latest
  docker run -d -m 4G -p 8081:8080 trinodb/trino:latest
  pip install pyyaml duckdb sqlglot
  python3 tests/detections/run.py [folder of a copy of github.com/ThreatDefence/agentic-attack-detections]

KQL runs on Microsoft's Kusto emulator. The Athena SQL runs on Trino, the engine that Athena is built on. The Google SQL is translated by
sqlglot and runs on DuckDB. The Logs Explorer filters run on the small reader below, which follows Google's description of the language.
Each version of a rule has to find the planted attacker and nobody else.
With the folder, the AWS rules and the vault rule also run over ThreatDefence's published samples of two real intrusions, the way a schedule would.
"""
import collections, concurrent.futures as cf, datetime as dt, gzip, json, os, re, sys, time, urllib.request
import duckdb, sqlglot, yaml

HERE = os.path.dirname(os.path.abspath(__file__))
RULES = {c: {r['id']: r for r in yaml.safe_load(open(f'{HERE}/../../detections/{c}.yaml'))} for c in ('azure', 'aws', 'gcp')}
KUSTO, TRINO = os.environ.get('KUSTO', 'http://localhost:8080'), os.environ.get('TRINO', 'http://localhost:8081')
# Two runs at once on the same engines get in each other's way: give each its own database and schema with KUSTO_DB and TRINO_SCHEMA.
DB, SCHEMA = os.environ.get('KUSTO_DB', 'NetDefaultDB'), os.environ.get('TRINO_SCHEMA', 'default')
NOW = dt.datetime(2026, 12, 20, 12, 0)
BAD, HOME = '198.51.100.24', '203.0.113.10'
failed = 0


def ok(good, what, info=''):
    global failed
    failed += not good
    print('  ok  ' if good else '  FAIL', what, '' if good else str(info)[:900])


def at(minutes): return (NOW - dt.timedelta(minutes=100 - minutes)).strftime('%Y-%m-%dT%H:%M:%SZ')


# ---------- engines ----------
def kusto(kind, csl):
    r = urllib.request.Request(f'{KUSTO}/v1/rest/{kind}', json.dumps({'db': DB, 'csl': csl}).encode(), {'Content-Type': 'application/json'})
    try: t = json.load(urllib.request.urlopen(r, timeout=120))['Tables'][0]
    except urllib.error.HTTPError as e: raise RuntimeError(e.read().decode()[:1200] + '\n' + csl[:400])
    return [dict(zip([c['ColumnName'] for c in t['Columns']], x)) for x in t['Rows']]


def fill(table, columns, rows):
    kusto('mgmt', f'.drop table {table} ifexists')
    kusto('mgmt', f'.create table {table} (' + ', '.join(f'{k}:{v}' for k, v in columns.items()) + ')')
    kusto('mgmt', f".create table {table} ingestion json mapping 'm' '" + json.dumps([{'column': c, 'Properties': {'Path': '$.' + c}} for c in columns]) + "'")
    for i in range(0, len(rows), 500):
        kusto('mgmt', f".ingest inline into table {table} with (format='multijson', ingestionMappingReference='m') <|\n" + '\n'.join(json.dumps(r) for r in rows[i:i + 500]))
    assert kusto('query', f'{table} | count')[0]['Count'] == len(rows), 'not every row arrived'


def trino(sql):
    r = json.load(urllib.request.urlopen(urllib.request.Request(TRINO + '/v1/statement', sql.encode(), {'X-Trino-User': 't', 'X-Trino-Catalog': 'memory', 'X-Trino-Schema': SCHEMA})))
    rows, cols = [], []
    while True:
        if 'error' in r: raise RuntimeError(r['error']['message'] + '\n' + sql[:400])
        cols = [c['name'] for c in r.get('columns', [])] or cols
        rows += r.get('data', [])
        if 'nextUri' not in r: return [dict(zip(cols, x)) for x in rows]
        r = json.load(urllib.request.urlopen(r['nextUri']))


# ---------- a reader for Google's filter language: NOT binds first, then OR, then AND. A new line means AND ----------
def matches(filter, entry):
    toks, line = [], []
    for l in filter.strip().split('\n'):
        line = re.findall(r'"(?:[^"\\]|\\.)*"|=~|!~|!=|>=|<=|[=<>:()]|[\w.\-]+', l)
        toks += (['AND'] if toks else []) + line
    pos = 0

    def peek(): return toks[pos] if pos < len(toks) else None
    def take():
        nonlocal pos
        pos += 1
        return toks[pos - 1]
    def values(path):
        out = [entry]
        for p in path.split('.'):
            out = [x for o in out for x in ([o[p]] if isinstance(o, dict) and p in o else [])]
            out = [y for x in out for y in (x if isinstance(x, list) else [x])]
        return out
    def both():
        v = either()
        while peek() == 'AND': take(); v = either() and v
        return v
    def either():
        v = one()
        while peek() == 'OR': take(); v = one() or v
        return v
    def one():
        t = take()
        if t == 'NOT': return not one()
        if t == '(':
            v = both()
            assert take() == ')', 'bracket'
            return v
        if t == 'log_id':
            take(); v = json.loads(take()); take()
            return entry['logName'].endswith('/' + v.replace('/', '%2F'))
        op = take()
        if peek() == '(':
            take(); want = [json.loads(take())]
            while take() == 'OR': want.append(json.loads(take()))
        else:
            x = take(); want = [json.loads(x) if x[0] == '"' else x]
        have = values(t)
        if op == '=': return any(str(h) == str(w) for h in have for w in want)
        if op == '=~': return any(re.search(w, str(h)) for h in have for w in want)
        if op == '>': return any(float(h) > float(w) for h in have for w in want)
        raise ValueError(op)
    v = both()
    assert pos == len(toks), ('left over', toks[pos:])
    return v


# ---------- Azure ----------
SUB = '/subscriptions/0000/resourceGroups/shop/providers/'
az, kv = [], []


def arm(m, who, op, res, ip=BAD, status='Success', props=None, agent='python-requests/2.32', corr=None, opid=None):
    az.append(dict(t=at(m), who=who, op=op, res=SUB + res, ip=ip, status=status, props=props or {}, agent=agent, corr=corr or f'c{len(az)}', opid=opid or corr or f'o{len(az)}'))


EVIL, OPS, PIPE = 'evil-sp', 'ops@example.com', 'pipeline-sp'
C, ST = 'Microsoft.Compute/virtualMachines/', 'Microsoft.Storage/storageAccounts/'
VAULT = 'Microsoft.KeyVault/vaults/'
arm(1, 'named-sp', 'Microsoft.Resources/deployments/write', 'Microsoft.Compute/virtualMachines/artx-114', ip='198.51.100.31', agent='artex-audit/1.0')
for i in range(3): arm(2 + i, EVIL, 'Microsoft.Compute/virtualMachines/runCommand/action', C + f'vm{i}')
for i in range(3): arm(6 + i, EVIL, 'Microsoft.Storage/storageAccounts/listKeys/action', ST + f'st{i}')
OWNER, READER = '8e3af657-a8ff-443c-a75c-2fe8c4bcb635', 'acdd72a7-3385-48ef-bd42-f606fba81ae7'
role = lambda g: {'requestbody': json.dumps({'Properties': {'RoleDefinitionId': f'/providers/Microsoft.Authorization/roleDefinitions/{g}', 'roleDefinitionId': g}})}
RA = 'Microsoft.Authorization/roleAssignments/'
arm(10, EVIL, 'Microsoft.Authorization/roleAssignments/write', RA + 'a1', status='Start', props=role(OWNER), corr='r1')
arm(10.1, EVIL, 'Microsoft.Authorization/roleAssignments/write', RA + 'a1', status='Success', corr='r1')
arm(12, EVIL, 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials/write', 'Microsoft.ManagedIdentity/userAssignedIdentities/id1/federatedIdentityCredentials/x')
arm(13, EVIL, 'Microsoft.Insights/diagnosticSettings/delete', VAULT + 'kv1/providers/microsoft.insights/diagnosticSettings/toSentinel')
for i in range(5): arm(14 + i, EVIL, 'Microsoft.Storage/storageAccounts/delete', ST + f'st{i}')
for i in range(15): arm(20 + i * .1, EVIL, 'Microsoft.Resources/deployments/validate/action', f'Microsoft.Resources/deployments/d{i}')
# near misses: two machines, two keys, a reader role, an owner role that was refused, four deletions, the word inside another word
for i in range(2): arm(30 + i, OPS, 'Microsoft.Compute/virtualMachines/runCommand/action', C + f'vm{i}', HOME)
for i in range(6): arm(31 + i, OPS, 'Microsoft.Storage/storageAccounts/listKeys/action', ST + f'st{i % 2}', HOME)
arm(40, OPS, 'Microsoft.Authorization/roleAssignments/write', RA + 'a2', HOME, 'Start', role(READER), corr='r2')
arm(40.1, OPS, 'Microsoft.Authorization/roleAssignments/write', RA + 'a2', HOME, corr='r2')
for i in range(4): arm(42 + i, OPS, 'Microsoft.Storage/storageAccounts/delete', ST + f'old{i}', HOME)
for i in range(10):                                                           # ten runs, and two log rows for each
    for s in ('Start', 'Success'): arm(47 + i, PIPE, 'Microsoft.Resources/deployments/validate/action', f'Microsoft.Resources/deployments/p{i}', HOME, s, agent='Azure-CLI', corr=f'p{i}')
arm(58, OPS, 'Microsoft.Insights/diagnosticSettings/write', VAULT + 'kv1', HOME)
arm(59, OPS, 'Microsoft.Compute/virtualMachines/write', C + 'smartexport-1', HOME, agent='Smartexport/2')
for s in ('Start', 'Failure'): arm(60, OPS, RA + 'write', RA + 'a3', HOME, s, role(OWNER) if s == 'Start' else {}, '', 'r3')
# other forms of the same attacks, each from an address of its own
OTHER = {k: f'198.51.100.{n}' for n, k in enumerate(('store', 'bracket', 'arc', 'sets', 'secrets', 'elevate', 'eligible', 'databases', 'group', 'no-id', 'one-id', 'instances', 'sharedkeys', 'described', 'justified', 'forged', 'forged-object'), 32)}


def other(who, op, res, **more): arm(61, f'{who}-sp', op, res, OTHER[who], **more)


other('store', 'Microsoft.Storage/storageAccounts/write', ST + 'artexstore01')
other('bracket', 'Microsoft.Storage/storageAccounts/write', ST + 'plain', agent='Mozilla/5.0 [artex-audit/1.0]')
for i in range(3): other('arc', 'Microsoft.HybridCompute/machines/extensions/write', f'Microsoft.HybridCompute/machines/arc{i}/extensions/CustomScript')
for i in range(3): other('sets', 'Microsoft.Compute/virtualMachineScaleSets/extensions/write', f'Microsoft.Compute/virtualMachineScaleSets/set{i}/extensions/CustomScript')
other('secrets', 'Microsoft.ContainerService/managedClusters/listClusterAdminCredential/action', 'Microsoft.ContainerService/managedClusters/aks1')
other('secrets', 'Microsoft.MachineLearningServices/workspaces/datastores/listsecrets/action', 'Microsoft.MachineLearningServices/workspaces/ml1/datastores/d')
other('secrets', 'microsoft.app/containerapps/listsecrets/action', 'microsoft.app/containerapps/app1')
other('elevate', 'Microsoft.Authorization/elevateAccess/action', 'Microsoft.Authorization')
ELIGIBLE = 'Microsoft.Authorization/roleEligibilityScheduleRequests/'
for s in ('Start', 'Success'): other('eligible', ELIGIBLE + 'write', ELIGIBLE + 'e1', status=s, props=role(OWNER) if s == 'Start' else {}, corr='e1')
for op, res in (('Sql/managedInstances', 'mi1'), ('Sql/managedInstances/databases', 'mi1/databases/d'), ('DataProtection/backupVaults/backupInstances', 'v/backupInstances/b'), ('DocumentDB/databaseAccounts/gremlinDatabases', 'c/gremlinDatabases/g'),
                ('Storage/storageAccounts/blobServices/containers', 's/blobServices/default/containers/c')): other('databases', f'Microsoft.{op}/delete', f'Microsoft.{op.split("/")[0]}/{op.split("/")[1]}/{res}')
other('group', 'Microsoft.Resources/subscriptions/resourceGroups/delete', '')
for i in range(15): other('no-id', 'Microsoft.Resources/deployments/validate/action', f'Microsoft.Resources/deployments/n{i}', corr='none')
# one correlation ID for a whole sweep, because a caller may be able to choose it. Each call still has an operation ID of its own
for i in range(15): other('one-id', 'Microsoft.Resources/deployments/validate/action', f'Microsoft.Resources/deployments/k{i}', corr='same', opid=f'k{i}')
for i in range(3): other('instances', 'Microsoft.Compute/virtualMachineScaleSets/virtualMachines/runCommand/action', f'Microsoft.Compute/virtualMachineScaleSets/set1/virtualMachines/{i}')
for i in range(2): other('sharedkeys', 'Microsoft.OperationalInsights/workspaces/sharedKeys/action', f'Microsoft.OperationalInsights/workspaces/w{i}')
other('sharedkeys', 'Microsoft.DocumentDB/databaseAccounts/readonlykeys/action', 'Microsoft.DocumentDB/databaseAccounts/c1')
# the words for a removal, in text that the caller writes, must not hide a grant
owner = lambda more: {'requestbody': json.dumps({'Properties': {**more, 'roleDefinitionId': f'/providers/Microsoft.Authorization/roleDefinitions/{OWNER}'}})}
FAKE = 'x","RequestType":"AdminRemove","y":"'
for who, op, more in (('described', RA, {'Description': 'AdminRemove'}), ('justified', ELIGIBLE, {'RequestType': 'AdminAssign', 'Justification': 'after SelfDeactivate'}), ('forged', ELIGIBLE, {'requestType': 'AdminAssign', 'justification': FAKE})):
    for s in ('Start', 'Success'): other(who, op + 'write', op + who, status=s, props=owner(more) if s == 'Start' else {}, corr=who)
for s in ('Start', 'Success'): other('forged-object', ELIGIBLE + 'write', ELIGIBLE + 'fo', status=s, props={'requestbody': json.loads(owner({'requestType': 'AdminAssign', 'justification': FAKE})['requestbody'])} if s == 'Start' else {}, corr='fo')
# more near misses: three settings of one web app, refused keys, a refused trust, an eligible role that was taken away
for x in ('appsettings', 'connectionstrings', 'publishingcredentials'): arm(62, 'web@example.com', 'Microsoft.Web/sites/config/list/action', f'Microsoft.Web/sites/shop/config/{x}', '203.0.113.11')
for i in range(3):
    for s in ('Start', 'Failure'): arm(63, 'refused@example.com', 'Microsoft.Storage/storageAccounts/listKeys/action', ST + f'no{i}', '203.0.113.12', s, corr=f'no{i}')
for s in ('Start', 'Failure'): arm(64, OPS, 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials/write', 'Microsoft.ManagedIdentity/userAssignedIdentities/id2/federatedIdentityCredentials/y', HOME, s, corr='f2')
for s in ('Start', 'Success'): arm(65, OPS, ELIGIBLE + 'write', ELIGIBLE + 'e2', HOME, s, {'requestbody': role(OWNER)['requestbody'].replace('{"Properties": {', '{"Properties": {"RequestType": "AdminRemove", ')} if s == 'Start' else {}, corr='e2')
# who each rule has to find besides the main attacker: in both, or in one of the two
ALSO = {'azure-named': ({'store', 'bracket'}, {'store'}), 'azure-run-many': ({'arc', 'sets', 'instances'},) * 2, 'azure-keys': ({'secrets', 'sharedkeys'},) * 2, 'azure-strong-role': ({'elevate', 'eligible', 'described', 'justified', 'forged', 'forged-object'},) * 2, 'azure-mass-delete': ({'databases', 'group'},) * 2,
        'azure-dry-runs': ({'no-id', 'one-id'}, {'no-id', 'one-id'})}


def vault(m, who, item, ip=BAD, code=200, agent='curl/8', op='SecretGet'):
    kv.append(dict(t=at(m), who=who, uri=f'https://kv1.vault.azure.net/{item}?api-version=7.4', ip=ip, code=code, agent=agent, op=op))


for i in range(10): vault(i, EVIL, f'secrets/s{i}/0a1b')
for i in range(40): vault(i, 'app-sp', f'secrets/db/{i}', HOME)              # one secret, many versions and reads
for i in range(30): vault(i, 'lost-sp', f'secrets/s{i}', HOME, 403)           # refused, so nothing was read
for i in range(9): vault(i, 'job-sp', f'secrets/s{i}', HOME)
for i in range(12): vault(i, 'deploy-sp', f'secrets/s{i}', HOME, op='SecretSet')                       # written, not read
for i in range(12): vault(i, 'list-sp', f'secrets/s{i}/versions', HOME, op='SecretListVersions')        # version lists hold no value


def azure():
    print('Azure: Defender XDR tables and Sentinel tables')
    # Every third event has the operation and the resource only under "authorization", as text. Microsoft doesn't publish the form, so the rules have to read both
    xdr = [dict(Timestamp=r['t'], ReportId=f'r{i}', Application='Microsoft Azure', ActionType='Azure', AccountObjectId=r['who'], AccountDisplayName=r['who'], IPAddress=r['ip'], UserAgent=r['agent'],
                RawEventData={'status': r['status'], 'properties': r['props'], **({} if r['corr'] == 'none' else {'correlationId': r['corr'], 'operationId': r['opid']}),
                              **({'authorization': json.dumps({'action': r['op'], 'scope': r['res']})} if i % 3 == 0 else {'operationName': r['op'], 'resourceId': r['res']})}) for i, r in enumerate(az)]
    xdr += [dict(xdr[2], Application='Amazon Web Services', AccountObjectId='aws', IPAddress='192.0.2.99') for i in range(5)]
    fill('CloudAppEvents', dict(Timestamp='datetime', ReportId='string', Application='string', ActionType='string', AccountObjectId='string', AccountDisplayName='string', AccountId='string', OAuthAppId='string', ObjectId='string', IPAddress='string', UserAgent='string', RawEventData='dynamic'), xdr)
    # the Activity Log writes operation names in capitals
    fill('AzureActivity', dict(TimeGenerated='datetime', Caller='string', CallerIpAddress='string', OperationNameValue='string', ActivityStatusValue='string', _ResourceId='string', Properties='string', CorrelationId='string', OperationId='string'),
         [dict(TimeGenerated=r['t'], Caller=r['who'], CallerIpAddress=r['ip'], OperationNameValue=r['op'].upper(), ActivityStatusValue=r['status'], _ResourceId=r['res'].lower(), Properties=json.dumps(r['props']), CorrelationId=r['corr'], OperationId=r['opid']) for r in az])
    fill('CloudKeyVaultEvents', dict(Timestamp='datetime', ReportId='string', VaultName='string', AzureResourceId='string', RequestUri='string', IPAddress='string', HttpStatusCode='int', AccountObjectId='string', AccountApplicationId='string', UserAgentHeader='string', ActivityName='string'),
         [dict(Timestamp=r['t'], ReportId=f'k{i}', VaultName='kv1', AzureResourceId=SUB + VAULT + 'kv1', RequestUri=r['uri'], IPAddress=r['ip'], HttpStatusCode=r['code'], AccountObjectId=r['who'], AccountApplicationId=r['who'], UserAgentHeader=r['agent'], ActivityName=r['op']) for i, r in enumerate(kv)])
    fill('AZKVAuditLogs', dict(TimeGenerated='datetime', _ResourceId='string', Id='string', RequestUri='string', CallerIpAddress='string', HttpStatusCode='int', Identity='dynamic', ClientInfo='string', OperationName='string'),
         [dict(TimeGenerated=r['t'], _ResourceId=SUB + VAULT + 'kv1', Id=r['uri'].split('?')[0], RequestUri=r['uri'], CallerIpAddress=r['ip'], HttpStatusCode=r['code'], Identity={'claim': {'appid': r['who'], 'http://schemas.microsoft.com/identity/claims/objectidentifier': r['who']}}, ClientInfo=r['agent'], OperationName=r['op']) for r in kv])
    for id, r in RULES['azure'].items():
        if 'xdr' not in r:      # web logs, which Defender XDR doesn't have. The visitors are those of the hunt's own case
            case = json.load(open(f'{HERE}/../hunts/{r["from"]}.agent-person-scanner.json'))
            fill('AppServiceHTTPLogs', json.load(open(f'{HERE}/../hunts/schemas.json'))['sentinel']['AppServiceHTTPLogs'], case['rows']['AppServiceHTTPLogs'])
            b = kusto('query', r['sentinel'])
            ok([x['ClientIp'] for x in b] == [BAD], f'{id}, Sentinel: only the attacker', b)
            entities(r, b)
            continue
        ip = '198.51.100.31' if id == 'azure-named' else BAD
        a, b = kusto('query', r['xdr']), kusto('query', r['sentinel'])
        found, want = [{x.get(c) for x in rows} for rows, c in ((a, 'IPAddress'), (b, 'CallerIpAddress'))], [{ip, *(OTHER[k] for k in more)} for more in ALSO.get(id, ((), ()))]
        ok(found[0] == want[0], f'{id}, Defender XDR: only the attacker', f'missed {want[0] - found[0]}, wrong {found[0] - want[0]}')
        ok(all(x['Timestamp'] and x['ReportId'] for x in a), f'{id}, Defender XDR: has Timestamp and ReportId', a)
        ok(found[1] == want[1], f'{id}, Sentinel: only the attacker', f'missed {want[1] - found[1]}, wrong {found[1] - want[1]}')
        entities(r, b)
        # one deleted group is enough, and the row has to say that it was a group and not five resources
        if id == 'azure-mass-delete':
            for name, rows, c in (('Defender XDR', a, 'IPAddress'), ('Sentinel', b, 'CallerIpAddress')):
                got = [(x['Deleted'], x['Locks'], x['Groups']) for x in rows if x[c] == OTHER['group']]
                ok(got == [(0, 0, 1)], f'{id}, {name}: one deleted group alerts, and is counted as a group', got)


def entities(r, rows):
    ok(all(x.get('TimeGenerated') and all(x.get(c) not in (None, '') for c in r['entities'].values()) for x in rows), f"{r['id']}: every entity has a value", rows)


# ---------- AWS ----------
AWS_COLS = dict(TimeGenerated='datetime', EventSource='string', EventName='string', EventTypeName='string', SourceIpAddress='string', UserAgent='string', ErrorCode='string', ErrorMessage='string', RequestParameters='string', RecipientAccountId='string',
                UserIdentityType='string', UserIdentityArn='string', UserIdentityAccessKeyId='string', UserIdentityInvokedBy='string', UserIdentityUserName='string', Label='string')


def sentinel_row(e):
    u = e.get('userIdentity') or {}
    s = lambda x: '' if x is None else x
    return dict(TimeGenerated=e['eventTime'], EventSource=e['eventSource'], EventName=e['eventName'], EventTypeName=s(e.get('eventType')), SourceIpAddress=s(e.get('sourceIPAddress')), UserAgent=s(e.get('userAgent')), ErrorCode=s(e.get('errorCode')), ErrorMessage=s(e.get('errorMessage')),
                RequestParameters=json.dumps(e['requestParameters'], separators=(',', ':')) if e.get('requestParameters') else '', RecipientAccountId=s(e.get('recipientAccountId')), UserIdentityType=s(u.get('type')), UserIdentityArn=s(u.get('arn')),
                UserIdentityAccessKeyId=s(u.get('accessKeyId')), UserIdentityInvokedBy=s(u.get('invokedBy')), UserIdentityUserName=s(u.get('userName')), Label=e.get('label', ''))


ct = []
ACC = '111122223333'


def trail(m, who, source, event, params=None, ip=BAD, err=None, agent='Boto3/1.40', kind='IAMUser', by=None, msg=None, etype='AwsApiCall'):
    arn = {'IAMUser': f'arn:aws:iam::{ACC}:user/{who}', 'AssumedRole': f'arn:aws:sts::{ACC}:assumed-role/{who}', 'Root': f'arn:aws:iam::{ACC}:root', 'FederatedUser': f'arn:aws:sts::{ACC}:federated-user/{who}'}[kind]
    ct.append({'eventTime': at(m), 'eventSource': source + '.amazonaws.com', 'eventName': event, 'eventType': etype, 'sourceIPAddress': ip, 'userAgent': agent, 'errorCode': err, 'errorMessage': msg, 'requestParameters': params, 'recipientAccountId': ACC,
               'userIdentity': {'type': kind, 'arn': arn, 'accountId': ACC, 'accessKeyId': None if kind == 'Root' else ('AKIA' if kind == 'IAMUser' else 'ASIA') + who[:4].upper(), 'invokedBy': by}})


LEAK, SSO, VM = 'leaked', 'Admins/dana', 'web-role/i-0abc12345678def00'
D = 'AccessDenied'
trail(1, 'named', 'ec2', 'CreateKeyPair', {'keyName': 'artex-i8357-root'}, agent='artex-audit/1.0')
calls = [('s3', 'ListBuckets'), ('iam', 'ListUsers'), ('iam', 'ListRoles'), ('lambda', 'ListFunctions20150331'), ('rds', 'DescribeDBInstances'), ('rds', 'DescribeDBClusters'), ('eks', 'ListClusters'), ('ecs', 'ListServices'), ('sqs', 'ListQueues'), ('sns', 'ListTopics')]
for i, (s, e) in enumerate(calls): trail(2 + i * .02, LEAK, s, e, err=D if i % 2 else 'AccessDeniedException')
trail(2.5, LEAK, 'ec2', 'RunInstances', {}, err='Client.DryRunOperation')
for i in range(5): trail(3 + i * .1, LEAK, 'sts', 'AssumeRole', {'roleArn': f'arn:aws:iam::{ACC}:role/r{i}', 'roleSessionName': 's'} if i < 4 else None, err=D, msg=f'User: x is not authorized to perform: sts:AssumeRole on resource: arn:aws:iam::{ACC}:role/r{i}')
trail(5, VM, 'sts', 'GetCallerIdentity', ip='203.0.113.50', kind='AssumedRole')
trail(6, VM, 'sts', 'GetCallerIdentity', kind='AssumedRole')
for i in range(6): trail(7 + i * .1, LEAK, 'secretsmanager', 'GetSecretValue', {'secretId': f'prod/{i}'})
for i in range(4): trail(8 + i * .1, LEAK, 'ssm', 'GetParameter', {'name': f'/prod/{i}', 'withDecryption': True})
trail(9, LEAK, 'logs', 'FilterLogEvents', {'logGroupName': 'app', 'filterPattern': '?mongo ?password ?AKIA', 'limit': 1000})
trail(10, LEAK, 'iam', 'CreateUser', {'userName': 'backup-svc'})
trail(10.5, LEAK, 'iam', 'CreateServiceSpecificCredential', {'userName': 'backup-svc', 'serviceName': 'bedrock.amazonaws.com'})
trail(11, LEAK, 'sts', 'GetFederationToken', {'name': 'x'})
trail(12, LEAK, 'ssm', 'SendCommand', {'instanceIds': ['i-1'], 'documentName': 'AWS-RunShellScript'})
trail(13, LEAK, 'ec2', 'ModifySnapshotAttribute', {'snapshotId': 'snap-1', 'attributeType': 'CREATE_VOLUME_PERMISSION', 'createVolumePermission': {'add': {'items': [{'userId': '999988887777'}]}}})
trail(13.5, LEAK, 'rds', 'ModifyDBSnapshotAttribute', {'dBSnapshotIdentifier': 'db', 'attributeName': 'restore', 'valuesToAdd': ['all']})
trail(14, LEAK, 'cloudtrail', 'StopLogging', {'name': 'main'}, err=D)
trail(14.5, LEAK, 'guardduty', 'UpdateDetector', {'detectorId': 'd', 'enable': False})
trail(15, 'root', 'signin', 'ConsoleLogin', kind='Root', etype='AwsConsoleSignIn')
# near misses
for i in range(4): trail(30 + i, SSO, 'sts', 'AssumeRole', {'roleArn': f'arn:aws:iam::{ACC}:role/x{i}'}, HOME, D, kind='AssumedRole')
for i in range(20): trail(30 + i * .1, 'Audit/scanner', 'sts', 'AssumeRole', {'roleArn': f'arn:aws:iam::{i:012d}:role/Audit'}, HOME, D, kind='AssumedRole')
for s, e in calls[:4]: trail(32, SSO, s, e, ip=HOME, err=D, kind='AssumedRole')
for ip in ('203.0.113.51', '10.0.0.7', '172.16.4.4'): trail(33, 'api-role/i-0123456789abcdef0', 's3', 'GetObject', ip=ip, kind='AssumedRole')
trail(33, 'api-role/i-0123456789abcdef0', 'kms', 'Decrypt', ip='ec2.amazonaws.com', kind='AssumedRole', by='ec2.amazonaws.com')
for i in range(40): trail(34 + i * .1, 'app-role/i-0aaaaaaaaaaaaaaa1', 'secretsmanager', 'GetSecretValue', {'secretId': f'app/{i % 3}'}, '203.0.113.52', kind='AssumedRole')
for i in range(12): trail(35, 'lost-role/s', 'secretsmanager', 'GetSecretValue', {'secretId': f'n/{i}'}, HOME, D, kind='AssumedRole')
trail(36, SSO, 'logs', 'FilterLogEvents', {'logGroupName': 'app', 'filterPattern': 'ERROR'}, HOME, kind='AssumedRole')
trail(37, SSO, 'iam', 'CreateRole', {'roleName': 'smartexport'}, HOME, kind='AssumedRole', agent='Smartexport/1')
trail(37, 'ci', 'iam', 'CreateUser', {'userName': 'x'}, HOME, D)
trail(38, SSO, 'ssm', 'StartSession', {'target': 'i-1'}, HOME, kind='AssumedRole')
trail(39, SSO, 'sts', 'GetSessionToken', None, HOME, D, kind='AssumedRole')
trail(40, SSO, 'ec2', 'ModifySnapshotAttribute', {'snapshotId': 'snap-2', 'createVolumePermission': {'remove': {'items': [{'userId': '999988887777'}]}}}, HOME, kind='AssumedRole')
trail(41, SSO, 'guardduty', 'UpdateDetector', {'detectorId': 'd', 'enable': True}, HOME, kind='AssumedRole')
trail(42, 'root', 'kms', 'RotateKey', ip='AWS Internal', kind='Root', etype='AwsServiceEvent')
trail(43, SSO, 'bedrock', 'PutUseCaseForModelAccess', {}, HOME, kind='AssumedRole')


# One identity for each case, in a table of their own: (rule, identity, whether the rule has to name it)
main, ct, CASES = ct, [], []


def case(rule, who, found): CASES.append((rule, who, found)); return who


for i, v in enumerate([{'keyName': 'artex'}, {'userName': 'ArtexAgent'}, {'roleName': 'artx_probe'}]): trail(1, case('aws-named', f'name-{i}', True), 'ec2', 'CreateKeyPair', v, agent='aws-cli/2')
trail(1, case('aws-named', 'artex-worker/s1', True), 's3', 'ListBuckets', kind='AssumedRole')
for i, v in enumerate(['iam::1:role/artex-worker', 'iam::1:role/team/artex-worker', 's3:::artex-loot']): trail(1, case('aws-named', f'arn-{i}', True), 'sts', 'AssumeRole', {'roleArn': 'arn:aws:' + v, 'roleSessionName': 's'})
trail(1, case('aws-named', 'agent', True), 's3', 'ListBuckets', agent='Mozilla/5.0 (X11;artex-audit/1.0)')
trail(1, case('aws-named', 'arn-not', False), 'sts', 'AssumeRole', {'roleArn': 'arn:aws:iam::1:role/smartexport', 'roleSessionName': 's'})
trail(1, case('aws-named', 'name-not', False), 'ec2', 'CreateKeyPair', {'keyName': 'smartexport'}, agent='aws-cli/2')
for i, (s, e) in enumerate(calls): trail(2, case('aws-refused', 'dry', True) if not i else 'dry', s, e, err=D if i < 7 else 'Client.DryRunOperation')
trail(5, case('aws-harvest', 'whole-store', True), 'ssm', 'GetParametersByPath', {'path': '/', 'recursive': True, 'withDecryption': True})
trail(5, case('aws-harvest', 'names-list', True), 'ssm', 'GetParameters', {'names': [f'/a/{i}' for i in range(10)], 'withDecryption': True})
trail(5, case('aws-harvest', 'batch-list', True), 'secretsmanager', 'BatchGetSecretValue', {'secretIdList': [f'b/{i}' for i in range(12)]})
for i in range(12): trail(5 + i * .1, case('aws-harvest', 'app-path', False) if not i else 'app-path', 'ssm', 'GetParametersByPath', {'path': '/app/prod', 'recursive': True, 'withDecryption': True}, HOME)
for i in range(3): trail(5 + i, case('aws-harvest', 'same-list', False) if not i else 'same-list', 'ssm', 'GetParameters', {'names': [f'/c/{n}' for n in range(8)]}, HOME)
trail(5, case('aws-harvest', 'twice-named', False), 'secretsmanager', 'BatchGetSecretValue', {'secretIdList': [f'job/{i}' for i in range(6)]}, HOME)
for i in range(6): trail(5, 'twice-named', 'secretsmanager', 'GetSecretValue', {'secretId': f'arn:aws:secretsmanager:eu-west-1:{ACC}:secret:job/{i}-AbC12{i}'}, HOME)
trail(6, case('aws-log-search', 'many-groups', True), 'logs', 'StartQuery', {'logGroupNames': [f'g{i}' for i in range(7)], 'queryString': 'filter @message like /password/'})
trail(6, 'many-groups', 'logs', 'StartQuery', {'logGroupIdentifiers': ['g6', 'g7'], 'queryString': 'filter @message like /password/'})
trail(6, 'many-groups', 'logs', 'FilterLogEvents', {'logGroupIdentifier': 'g8', 'filterPattern': 'password'})
trail(7, case('aws-way-back', 'fed', True), 'iam', 'CreateUser', {'userName': 'x'}, kind='FederatedUser')
trail(7, case('aws-remote-code', 'fed', True), 'ssm', 'SendCommand', {'targets': [{'key': 'tag:env', 'values': ['prod']}]}, kind='FederatedUser')
trail(7, case('aws-ai-access', 'fed', True), 'bedrock', 'PutUseCaseForModelAccess', {}, kind='FederatedUser')
GD = {'detectorId': 'd'}
for i, (s, e, v) in enumerate([('cloudtrail', 'UpdateTrail', {'name': 'main', 'isMultiRegionTrail': False}), ('cloudtrail', 'UpdateEventDataStore', {'eventDataStore': 'x', 'multiRegionEnabled': False}),
                               ('guardduty', 'UpdateDetector', {**GD, 'features': [{'name': 'S3_DATA_EVENTS', 'status': 'DISABLED'}]}), ('guardduty', 'UpdateMemberDetectors', {**GD, 'accountIds': ['1'], 'features': [{'name': 'RUNTIME_MONITORING', 'status': 'DISABLED'}]}),
                               ('guardduty', 'UpdateOrganizationConfiguration', {**GD, 'autoEnableOrganizationMembers': 'NONE'}), ('guardduty', 'UpdateOrganizationConfiguration', {**GD, 'autoEnable': False})]): trail(8, case('aws-blind', f'blind-{i}', True), s, e, v)
trail(8, case('aws-blind', 'see-more', False), 'guardduty', 'UpdateDetector', {**GD, 'enable': True, 'features': [{'name': 'S3_DATA_EVENTS', 'status': 'ENABLED'}]}, HOME)
trail(8, case('aws-blind', 'see-all', False), 'guardduty', 'UpdateOrganizationConfiguration', {**GD, 'autoEnableOrganizationMembers': 'ALL'}, HOME)
# the wider filter that the page offers for the four rules: a role that was taken with a key, and single sign-on
trail(9, 'deploy/s1', 'iam', 'CreateUser', {'userName': 'x'}, kind='AssumedRole')
trail(9, 'AWSReservedSSO_Admins_0123456789abcdef/dana', 'iam', 'CreateUser', {'userName': 'x'}, HOME, kind='AssumedRole')
# the caller chooses the name of a session, and can make a role whose name differs only in capitals
for who in ('deploy/AWSReservedSSO_x', 'awsreservedsso_x/s1'): trail(9, who, 'iam', 'CreateUser', {'userName': 'x'}, kind='AssumedRole')
ct, more = main, ct
TROW = 'eventtime varchar, eventsource varchar, eventname varchar, eventtype varchar, sourceipaddress varchar, useragent varchar, errorcode varchar, errormessage varchar, requestparameters varchar, recipientaccountid varchar, useridentity row(type varchar, arn varchar, accesskeyid varchar, invokedby varchar), "timestamp" varchar'
trino_sql = lambda q, now: q.replace('current_timestamp', f"TIMESTAMP '{now:%Y-%m-%d %H:%M:%S} UTC'")


def fill_trino(events):
    trino('DROP TABLE IF EXISTS cloudtrail_logs_pp')
    trino(f'CREATE TABLE cloudtrail_logs_pp ({TROW})')
    for i in range(0, len(events), 400):
        rows = []
        for e in events[i:i + 400]:
            u = e.get('userIdentity') or {}
            j = {k.lower(): e.get(k) for k in ('eventTime', 'eventSource', 'eventName', 'eventType', 'sourceIPAddress', 'userAgent', 'errorCode', 'errorMessage', 'recipientAccountId')}
            j.update(requestparameters=json.dumps(e['requestParameters'], separators=(',', ':')) if e.get('requestParameters') else None, useridentity={k.lower(): u.get(k) for k in ('type', 'arn', 'accessKeyId', 'invokedBy')}, timestamp=e['eventTime'][:10].replace('-', '/'))
            rows.append("('" + json.dumps(j).replace("'", "''") + "')")
        trino(f'INSERT INTO cloudtrail_logs_pp SELECT (CAST(json_parse(x) AS ROW({TROW}))).* FROM (VALUES {", ".join(rows)}) v(x)')


def same(kql, sql, a, b): return sorted({str(x.get(a)) for x in kql}) == sorted({str(x.get(b)) for x in sql})


def aws():
    print('AWS: CloudTrail in Sentinel, and in Athena')
    fill('AWSCloudTrail', AWS_COLS, [sentinel_row(e) for e in ct])
    fill_trino(ct)
    want = {'aws-named': 'user/named', 'aws-machine-outside': VM, 'aws-root': ':root'}
    for id, r in RULES['aws'].items():
        a, b, w = kusto('query', r['sentinel']), trino(trino_sql(r['native'], NOW)), want.get(id, 'user/' + LEAK)
        ok(a and all(x['UserIdentityArn'].endswith(w) for x in a), f'{id}, Sentinel: only the attacker', a)
        ok(b and all(x['who'].endswith(w) for x in b), f'{id}, Athena: only the attacker', b)
        entities(r, a)
    shared = kusto('query', RULES['aws']['aws-copies-shared']['sentinel'])[0]
    ok(sorted(shared['SharedWith'] if isinstance(shared['SharedWith'], list) else json.loads(shared['SharedWith'])) == ['999988887777', 'all'], 'aws-copies-shared: names the outside account and everyone', shared)
    aws_cases()


def aws_cases():
    fill('AWSCloudTrail', AWS_COLS, [sentinel_row(e) for e in more])
    fill_trino(more)
    size = lambda x: len(x if isinstance(x, list) else json.loads(x))
    for id in sorted({c[0] for c in CASES}):
        r = RULES['aws'][id]
        a = {x['UserIdentityArn'].split('/', 1)[1]: x for x in kusto('query', r['sentinel'])}
        b = {x['who'].split('/', 1)[1]: x for x in trino(trino_sql(r['native'], NOW))}
        for _, who, found in [c for c in CASES if c[0] == id]:
            ok((who in a) == found and (who in b) == found, f"{id}: {'finds' if found else 'leaves out'} {who}", f'Sentinel {who in a}, Athena {who in b}')
        if id == 'aws-refused': ok([a['dry'].get(k) for k in ('Refused', 'DryRunsAllowed')] == [b['dry'].get(k) for k in ('refused', 'dry_runs_allowed')] == [7, 3], 'aws-refused: a dry run that would have worked is no refusal', (a, b))
        if id == 'aws-log-search': ok(a['many-groups']['LogGroups'] == b['many-groups']['log_groups'] == 9, 'aws-log-search: counts each log group in a list', (a, b))
        if id == 'aws-harvest': ok(size(a.get('names-list', {}).get('Names', [])) == len(b.get('names-list', {}).get('names', [])) == 10, 'aws-harvest: names each parameter in a list', (a, b))
    page, r = open(f'{HERE}/../../detections/pages/aws.md').read(), RULES['aws']['aws-way-back']
    for lang, q, column in (('kql', r['sentinel'], 'UserIdentityArn'), ('sql', r['native'], 'who')):
        wide = re.search(rf'```{lang} title="Every role except single sign-on"[^\n]*\n(.*?)\n```', page, re.S)
        lines = [l for l in q.split('\n') if 'i-[0-9a-f]' in l]
        found = [] if not wide else kusto('query', q.replace(lines[0], wide[1])) if lang == 'kql' else trino(trino_sql(q.replace(lines[0], wide[1]), NOW))
        ok(len(lines) == 1 and {x[column].split('/', 1)[1] for x in found} == {'fed', 'deploy/s1', 'deploy/AWSReservedSSO_x', 'awsreservedsso_x/s1'}, f'the wider filter on the page, {lang}: finds the taken roles, leaves out single sign-on', found)


# ---------- Google Cloud ----------
gl = []
P = 'shop-prod'
SA, EDIT, DEV, APP = f'build@{P}.iam.gserviceaccount.com', f'deploy@{P}.iam.gserviceaccount.com', 'dev@example.com', f'app@{P}.iam.gserviceaccount.com'
G = '.googleapis.com'


def audit(m, who, service, method, res='projects/x', ip=BAD, code=None, req=None, sd=None, meta=None, agent='python-requests/2.32', data=False, subject=''):
    gl.append(dict(t=at(m), who=who, subject=subject, service=service + G, method=method, res=res, ip=ip, code=code, req=req, sd=sd, meta=meta, agent=agent, log='data_access' if data else 'activity'))


grant = lambda role, member, action='ADD': {'policyDelta': {'bindingDeltas': [{'action': action, 'role': role, 'member': member}]}}
SMV = 'google.cloud.secretmanager.v1.SecretManagerService.'
audit(1, 'named@example.com', 'compute', 'v1.compute.instances.insert', f'projects/{P}/zones/a/instances/artx-1', agent='artex-audit/1.0')
for s, me in [('storage', 'storage.buckets.list'), ('compute', 'v1.compute.instances.list'), ('secretmanager', SMV + 'ListSecrets'), ('iam', 'google.iam.admin.v1.ListServiceAccounts'), ('run', 'google.cloud.run.v1.Services.ListServices')]: audit(2, SA, s, me, code=7, data=True)
audit(3, SA, 'iam', 'google.iam.admin.v1.CreateServiceAccountKey', 'projects/-/serviceAccounts/333')
for i in range(3): audit(4 + i, SA, 'iamcredentials', 'GenerateAccessToken', f'projects/-/serviceAccounts/{i}', code=7 if i else None, req={'name': f'projects/-/serviceAccounts/a{i}@{P}.iam.gserviceaccount.com'}, data=True)
audit(8, SA, 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', sd=grant('roles/editor', f'serviceAccount:billing@{P}.iam.gserviceaccount.com'))
audit(9, SA, 'storage', 'storage.setIamPermissions', 'projects/_/buckets/backups', sd=grant('roles/storage.objectViewer', 'allUsers'))
audit(9.5, SA, 'run', 'google.cloud.run.v1.Services.SetIamPolicy', f'projects/{P}/services/litellm', req={'policy': {'bindings': [{'role': 'roles/run.invoker', 'members': ['allUsers']}]}})
audit(10, SA, 'logging', 'google.logging.v2.ConfigServiceV2.DeleteSink', f'projects/{P}/sinks/siem')
audit(10.5, SA, 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', sd={'policyDelta': {'auditConfigDeltas': [{'action': 'REMOVE', 'service': 'allServices', 'logType': 'DATA_READ'}]}})
for i in range(10): audit(11 + i * .1, SA, 'secretmanager', SMV + 'AccessSecretVersion', f'projects/{P}/secrets/s{i}/versions/latest', data=True)
audit(13, SA, 'compute', 'v1.compute.projects.setCommonInstanceMetadata', f'projects/{P}', meta={'projectMetadataDelta': {'modifiedMetadataKeys': ['ssh-keys']}})
audit(14, SA, 'iam', 'google.iam.v1.WorkloadIdentityPools.CreateWorkloadIdentityPoolProvider', f'projects/{P}/locations/global/workloadIdentityPools/p/providers/x')
audit(15, SA, 'orgpolicy', 'google.cloud.orgpolicy.v2.OrgPolicy.DeletePolicy', f'projects/{P}/policies/iam.disableServiceAccountKeyCreation')
for i in range(5): audit(16 + i * .1, SA, 'storage', 'storage.buckets.delete', f'projects/_/buckets/b{i}')
# the same attacks in the forms that are easy to miss, each by an account of its own where one entry is enough
FED = 'principal://iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/ci/subject/'   # a caller from an outside provider has no principalEmail
OUT, EVIL_SA = FED + 'evil', f'artex-scan@{P}.iam.gserviceaccount.com'
audit(20, 'plain@example.com', 'compute', 'v1.compute.instances.insert', f'projects/{P}/zones/a/instances/artex')
audit(20, EVIL_SA, 'storage', 'storage.buckets.list', data=True)
for s, me, d in [('storage', 'storage.buckets.list', True), ('compute', 'v1.compute.instances.list', True), ('secretmanager', SMV + 'ListSecrets', True), ('iam', 'google.iam.admin.v1.CreateServiceAccount', False), ('run', 'google.cloud.run.v1.Services.CreateService', False)]: audit(20, None, s, me, code=7, data=d, subject=OUT)
for i in range(3): audit(21, None, 'iamcredentials', 'GenerateAccessToken', f'projects/-/serviceAccounts/{i}', req={'name': f'projects/-/serviceAccounts/b{i}@{P}.iam.gserviceaccount.com'}, data=True, subject=OUT)
for i in range(10): audit(21, None, 'secretmanager', SMV + 'AccessSecretVersion', f'projects/{P}/secrets/t{i}/versions/1', data=True, subject=OUT)
for i in range(5): audit(21, None, 'cloudsql', 'cloudsql.backups.delete', f'projects/{P}/backups/{i}', subject=OUT)
audit(22, 'admin@evil', 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', sd=grant('roles/admin', 'user:x@example.net'))
audit(22, 'writer@evil', 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', sd=grant('roles/writer', 'user:x@example.net'))
audit(22, 'system@evil', 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', sd=grant('roles/owner', 'serviceAccount:x@billing-system.iam.gserviceaccount.com'))
audit(22, 'meta@evil', 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', meta=grant('roles/owner', 'user:x@example.net'))
audit(22, 'invite@evil', 'cloudresourcemanager', 'InsertProjectOwnershipInvite', f'projects/{P}', req={'member': 'user:x@example.net', 'projectId': P})
audit(23, 'async@evil', 'logging', 'google.logging.v2.ConfigServiceV2.UpdateBucketAsync', f'projects/{P}/locations/global/buckets/_Default')
audit(23, 'settings@evil', 'logging', 'google.logging.v2.ConfigServiceV2.UpdateSettings', 'organizations/1/settings')
audit(23, 'link@evil', 'logging', 'google.logging.v2.ConfigServiceV2.DeleteLink', f'projects/{P}/locations/global/buckets/_Default/links/logs')
audit(23, 'topic@evil', 'pubsub', 'google.pubsub.v1.Publisher.DeleteTopic', f'projects/{P}/topics/sentinel-topic')
audit(23, 'sub@evil', 'pubsub', 'google.pubsub.v1.Subscriber.DeleteSubscription', f'projects/{P}/subscriptions/sentinel-subscription-auditlogs')
audit(23, 'detach@evil', 'pubsub', 'google.pubsub.v1.Publisher.DetachSubscription', f'projects/{P}/subscriptions/sentinel-subscription-auditlogs')
audit(24, 'oldkeys@evil', 'compute', 'v1.compute.projects.setCommonInstanceMetadata', f'projects/{P}', meta={'projectMetadataDelta': {'addedMetadataKeys': ['sshKeys']}})
audit(25, 'custom@evil', 'orgpolicy', 'google.cloud.orgpolicy.v2.OrgPolicy.UpdateCustomConstraint', 'organizations/1/customConstraints/custom.noKeys')
audit(25, 'uncustom@evil', 'orgpolicy', 'google.cloud.orgpolicy.v2.OrgPolicy.DeleteCustomConstraint', 'organizations/1/customConstraints/custom.noKeys')
audit(25, 'oldstyle@evil', 'cloudresourcemanager', 'cloudresourcemanager.v1.projects.clearOrgPolicy', f'projects/{P}')
audit(26, 'project@evil', 'cloudresourcemanager', 'DeleteProject', f'projects/{P}')
audit(26, 'project3@evil', 'cloudresourcemanager', 'cloudresourcemanager.v3.projects.delete', f'projects/{P}')
# names that go on after artex, an agent in brackets, regional secrets, and a grant that is only in the metadata
PROBE = f'artexprobe@{P}.iam.gserviceaccount.com'
audit(20, PROBE, 'storage', 'storage.buckets.list', data=True)
audit(20, 'maker@evil', 'iam', 'google.iam.admin.v1.CreateServiceAccount', f'projects/{P}/serviceAccounts/{PROBE}')
audit(20, 'bracket@evil', 'storage', 'storage.buckets.list', agent='Mozilla/5.0 [artex-audit/1.0]', data=True)
for i in range(10): audit(21, 'region@evil', 'secretmanager', SMV + 'AccessSecretVersion', f'projects/{P}/locations/europe-west1/secrets/s{i}/versions/1', data=True)
audit(22, 'metapublic@evil', 'run', 'google.cloud.run.v1.Services.SetIamPolicy', f'projects/{P}/services/open', meta=grant('roles/run.invoker', 'allUsers'))
AGENT = '123@cloudservices.gserviceaccount.com'
for i in range(5): audit(26, '456@cloudservices.gserviceaccount.com', 'compute', 'v1.compute.disks.delete', f'projects/{P}/zones/a/disks/d{i}')   # data, whoever deletes it
for i in range(5): audit(26, 'machines@evil', 'compute', 'v1.compute.instances.delete', f'projects/{P}/zones/a/instances/w{i}')
GCP_WANT = {
    'gcp-everyone': {SA, 'metapublic@evil'}, 'gcp-named': {'named@example.com', 'plain@example.com', EVIL_SA, PROBE, 'maker@evil', 'bracket@evil', 'press@example.com'}, 'gcp-refused': {SA, OUT}, 'gcp-act-as': {SA, OUT}, 'gcp-harvest': {SA, OUT, 'region@evil'},
    'gcp-strong-role': {SA, 'admin@evil', 'writer@evil', 'system@evil', 'meta@evil', 'invite@evil'},
    'gcp-blind': {SA, 'async@evil', 'settings@evil', 'link@evil', 'topic@evil', 'sub@evil', 'detach@evil'}, 'gcp-metadata': {SA, 'oldkeys@evil'},
    'gcp-guard-off': {SA, 'custom@evil', 'uncustom@evil', 'oldstyle@evil'}, 'gcp-mass-delete': {SA, OUT, 'project@evil', 'project3@evil', 'machines@evil', '456@cloudservices.gserviceaccount.com'}}
# near misses. Three pipelines without a principalEmail aren't one caller, and callers without any name can't be told apart
for i in range(4):
    audit(29, None, 'iamcredentials', 'GenerateAccessToken', 'projects/-/serviceAccounts/9', HOME, req={'name': f'projects/-/serviceAccounts/p{i}@{P}.iam.gserviceaccount.com'}, data=True, subject=FED + f'pipe{i}')
    for k in range(4): audit(29, None, 'secretmanager', SMV + 'AccessSecretVersion', f'projects/{P}/secrets/p{i}-{k}/versions/1', HOME, data=True, subject=FED + f'pipe{i}')
for s in ('storage', 'compute', 'iam', 'run', 'pubsub'): audit(29, None, s, 'x.List', ip=HOME, code=7, data=True)
audit(29, 'refused@example.com', 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', HOME, code=7, sd=grant('roles/owner', 'user:dev@example.com'))
audit(29, DEV, 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', HOME, sd=grant('roles/editor', 'serviceAccount:service-1@compute-system.iam.gserviceaccount.com'))
audit(29, DEV, 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', HOME, sd=grant('roles/editor', 'serviceAccount:service-1@gcp-sa-cloudbuild.iam.gserviceaccount.com'))
audit(29, DEV, 'pubsub', 'google.pubsub.v1.Subscriber.DeleteSubscription', f'projects/{P}/subscriptions/orders', HOME)
audit(29, 'refused@example.com', 'compute', 'v1.compute.projects.setCommonInstanceMetadata', f'projects/{P}', HOME, code=7, meta={'projectMetadataDelta': {'addedMetadataKeys': ['ssh-keys']}})
audit(29, DEV, 'orgpolicy', 'google.cloud.orgpolicy.v2.OrgPolicy.CreateCustomConstraint', 'organizations/1/customConstraints/custom.new', HOME)
audit(29, 'press@example.com', 'compute', 'v1.compute.instances.insert', f'projects/{P}/zones/a/instances/artexpress', HOME)   # ordinary, but the page says that such a name is found
for who in (AGENT, 'system@google.com'):                                         # a machine group that shrinks
    for i in range(6): audit(29, who, 'compute', 'v1.compute.instances.delete', f'projects/{P}/zones/a/instances/group-{i}', HOME)
audit(29, DEV, 'compute', 'v1.compute.projects.setCommonInstanceMetadata', f'projects/{P}', HOME, meta={'projectMetadataDelta': {'deletedMetadataKeys': ['ssh-keys']}})   # the responder takes a key away
for s, me in [('storage', 'storage.buckets.list'), ('compute', 'v1.compute.instances.list'), ('run', 'x.ListServices'), ('iam', 'x.List')] * 3: audit(30, DEV, s, me, ip=HOME, code=7, data=True)
audit(31, DEV, 'iam', 'google.iam.admin.v1.CreateServiceAccountKey', ip=HOME, code=7)
for i in range(9): audit(32, 'tf@example.com', 'iamcredentials', 'GenerateAccessToken', 'projects/-/serviceAccounts/1', HOME, req={'name': f'projects/-/serviceAccounts/a{i % 2}@x.iam.gserviceaccount.com'}, data=True)
audit(33, DEV, 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', HOME, sd=grant('roles/viewer', 'user:new@example.com'))
audit(33, DEV, 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', HOME, sd=grant('roles/owner', 'user:old@example.com', 'REMOVE'))
audit(33, DEV, 'cloudresourcemanager', 'SetIamPolicy', f'projects/{P}', HOME, sd=grant('roles/editor', 'serviceAccount:123@cloudservices.gserviceaccount.com', 'REMOVE'))
audit(34, DEV, 'storage', 'storage.setIamPermissions', 'projects/_/buckets/site', HOME, sd=grant('roles/storage.objectViewer', 'allUsers', 'REMOVE'))
audit(34, DEV, 'logging', 'google.logging.v2.ConfigServiceV2.CreateSink', f'projects/{P}/sinks/new', HOME)
for i in range(40): audit(35, APP, 'secretmanager', SMV + 'AccessSecretVersion', f'projects/{P}/secrets/db/versions/{i}', HOME, data=True)
audit(36, DEV, 'compute', 'v1.compute.instances.setMetadata', f'projects/{P}/zones/a/instances/w', HOME, meta={'instanceMetadataDelta': {'addedMetadataKeys': ['owner']}})
for i in range(4): audit(37, DEV, 'storage', 'storage.buckets.delete', f'projects/_/buckets/o{i}', HOME)
audit(38, DEV, 'compute', 'v1.compute.instances.insert', f'projects/{P}/zones/a/instances/smartexport', HOME, agent='Smartexport/1')


def found(got, want): return f'missed {sorted(want - got)}, wrongly found {sorted(got - want, key=str)}'


def gcp():
    print('Google Cloud: audit logs in Sentinel, in Observability Analytics and in the Logs Explorer')
    fill('GCPAuditLogs', dict(TimeGenerated='datetime', PrincipalEmail='string', AuthenticationInfo='dynamic', ServiceName='string', MethodName='string', GCPResourceName='string', ProjectId='string', RequestMetadata='dynamic', Status='dynamic', Request='dynamic', ServiceData='dynamic', Metadata='dynamic'),
         [dict(TimeGenerated=r['t'], PrincipalEmail=r['who'] or '', AuthenticationInfo={**({'principalEmail': r['who']} if r['who'] else {}), **({'principalSubject': r['subject']} if r['subject'] else {})}, ServiceName=r['service'], MethodName=r['method'], GCPResourceName=r['res'], ProjectId=P, RequestMetadata={'callerIp': r['ip'], 'callerSuppliedUserAgent': r['agent']}, Status={} if r['code'] is None else {'code': r['code']},
               Request=r['req'] or {}, ServiceData=r['sd'] or {}, Metadata=r['meta'] or {}) for r in gl])
    db = duckdb.connect()
    db.execute('CREATE TABLE logs (bucket VARCHAR, timestamp TIMESTAMP, proto_payload STRUCT(audit_log STRUCT(service_name VARCHAR, method_name VARCHAR, resource_name VARCHAR, authentication_info STRUCT(principal_email VARCHAR, principal_subject VARCHAR), status STRUCT(code BIGINT), request JSON, service_data JSON, metadata JSON)))')
    # Google keeps the two kinds of log in two buckets, and a linked dataset shows one bucket
    for b in ('required', 'default'): db.execute(f"CREATE VIEW logs_{b} AS SELECT * EXCLUDE (bucket) FROM logs WHERE bucket = '{b}'")
    for r in gl:
        db.execute('INSERT INTO logs VALUES (?, ?, ?)', ['default' if r['log'] == 'data_access' else 'required', r['t'].replace('Z', ''), {'audit_log': {'service_name': r['service'], 'method_name': r['method'], 'resource_name': r['res'], 'authentication_info': {'principal_email': r['who'], 'principal_subject': r['subject'] or None}, 'status': None if r['code'] is None else {'code': r['code']},
                                                      'request': json.dumps(r['req']) if r['req'] else None, 'service_data': json.dumps(r['sd']) if r['sd'] else None, 'metadata': json.dumps(r['meta']) if r['meta'] else None}}])
    entries = [dict(who=r['who'] or r['subject'], logName=f"projects/{P}/logs/cloudaudit.googleapis.com%2F{r['log']}", protoPayload={'serviceName': r['service'], 'methodName': r['method'], 'resourceName': r['res'], 'authenticationInfo': {'principalEmail': r['who']} if r['who'] else {'principalSubject': r['subject']}, 'requestMetadata': {'callerIp': r['ip'], 'callerSuppliedUserAgent': r['agent']},
                    **({'status': {'code': r['code']}} if r['code'] is not None else {}), **({'request': r['req']} if r['req'] else {}), **({'serviceData': r['sd']} if r['sd'] else {}), **({'metadata': r['meta']} if r['meta'] else {})}) for r in gl]
    for id, r in RULES['gcp'].items():
        w = GCP_WANT.get(id, {SA})
        a = kusto('query', r['sentinel'])
        ok({x['Who'] for x in a} == w, f'{id}, Sentinel: every attacker and nobody else', found({x['Who'] for x in a}, w))
        entities(r, a)
        if 'sql' in r:
            q = db.execute(sqlglot.transpile(r['sql'].replace('`YOUR_PROJECT.YOUR_REQUIRED_DATASET._AllLogs`', 'logs_required').replace('`YOUR_PROJECT.YOUR_DEFAULT_DATASET._AllLogs`', 'logs_default'), read='bigquery', write='duckdb')[0])
            b = [dict(zip([c[0] for c in q.description], x)) for x in q.fetchall()]
            ok({x['who'] for x in b} == w, f'{id}, SQL: every attacker and nobody else', found({x['who'] for x in b}, w))
        if 'filter' in r:
            b = [e for e in entries if matches(r['filter'], e)]
            ok({x['who'] for x in b} == w, f'{id}, filter: every attacker and nobody else', found({x['who'] for x in b}, w))
    ok(kusto('query', RULES['gcp']['gcp-everyone']['sentinel'])[0]['Resources'].count('litellm') if isinstance(kusto('query', RULES['gcp']['gcp-everyone']['sentinel'])[0]['Resources'], str) else len(kusto('query', RULES['gcp']['gcp-everyone']['sentinel'])[0]['Resources']) == 2, 'gcp-everyone: finds the bucket and the Cloud Run service')


# ---------- samples of real intrusions, on an hourly schedule that looks back two hours ----------
def replay(folder):
    print('Samples of real intrusions, published by ThreatDefence (MIT License)')
    ev = [json.loads(l) for l in gzip.open(folder + '/lab/datasets/aws-stolen-credentials-intrusion/cloudtrail.jsonl.gz')]
    fill('Sample', AWS_COLS, [sentinel_row(e) for e in ev])
    hours = sorted({h + dt.timedelta(hours=k) for e in ev for h in [dt.datetime.fromisoformat(e['eventTime'][:13] + ':00:00')] for k in (1, 2)})

    def runs(job):
        id, h, keep = job
        rows = kusto('query', f"let AWSCloudTrail = Sample | where TimeGenerated between (datetime({h - dt.timedelta(hours=2)}) .. datetime({h})) {keep};\n" + RULES['aws'][id]['sentinel'])
        return id, keep, h, {x['UserIdentityArn'] for x in rows}
    ORDINARY = "| where Label !in ('attacker', 'attacker_resource')"
    out = collections.defaultdict(list)
    with cf.ThreadPoolExecutor(4) as ex:
        for id, keep, h, who in ex.map(runs, [(i, h, k) for i in RULES['aws'] for h in hours for k in ('', ORDINARY)]):
            if who: out[id, bool(keep)].append((h, who))
    print(f'  {len(ev)} events, {len(hours)} runs of each rule')
    print(f"  {'rule':24}{'runs that alerted':>18}{'identities':>12}{'on ordinary events alone':>27}")
    for id in RULES['aws']:
        a, b = out[id, False], out[id, True]
        print(f"  {id:24}{len(a):>18}{len(set().union(*(w for _, w in a))):>12}{len(b):>27}", *(sorted(set().union(*(w for _, w in b))) if b else []))
    kvs = [json.loads(l) for l in gzip.open(folder + '/lab/datasets/azure-stolen-service-principal-intrusion/events.jsonl.gz')]
    kvs = [e for e in kvs if e['category'] == 'AuditEvent']
    fill('AZKVAuditLogs', dict(TimeGenerated='datetime', _ResourceId='string', Id='string', RequestUri='string', CallerIpAddress='string', HttpStatusCode='int', Identity='dynamic', ClientInfo='string', OperationName='string', Label='string'),
         [dict(TimeGenerated=e['time'], _ResourceId=e['resourceId'], RequestUri=e['properties'].get('requestUri', ''), Id=e['properties'].get('id', ''), CallerIpAddress=e['callerIpAddress'], HttpStatusCode=e['properties'].get('httpStatusCode'), Identity=e.get('identity') or {}, ClientInfo=e['properties'].get('clientInfo', ''), OperationName=e['operationName'], Label=e['label']) for e in kvs])
    r = RULES['azure']['azure-vault-harvest']['sentinel']
    print('  azure-vault-harvest:', [(x['AppId'], x['Items'], x['Addresses']) for x in kusto('query', r)], 'ordinary events alone:', kusto('query', r.replace('AZKVAuditLogs', "AZKVAuditLogs | where Label != 'attacker'", 1)))


def own_space():
    global DB, SCHEMA
    if DB != 'NetDefaultDB':
        name, DB = DB, 'NetDefaultDB'
        if not any(d['DatabaseName'] == name for d in kusto('mgmt', '.show databases')): kusto('mgmt', f'.create database {name} volatile')
        DB = name
    if SCHEMA != 'default':
        name, SCHEMA = SCHEMA, 'default'
        trino(f'CREATE SCHEMA IF NOT EXISTS memory.{name}')
        SCHEMA = name


if __name__ == '__main__':
    t = time.time()
    own_space()
    azure(), aws(), gcp()
    if len(sys.argv) > 1: replay(sys.argv[1])
    print(f'{failed} failed' if failed else 'all good', f'in {time.time() - t:.0f} s')
    sys.exit(bool(failed))
