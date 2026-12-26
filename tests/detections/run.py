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
    r = urllib.request.Request(f'{KUSTO}/v1/rest/{kind}', json.dumps({'db': 'NetDefaultDB', 'csl': csl}).encode(), {'Content-Type': 'application/json'})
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
    r = json.load(urllib.request.urlopen(urllib.request.Request(TRINO + '/v1/statement', sql.encode(), {'X-Trino-User': 't', 'X-Trino-Catalog': 'memory', 'X-Trino-Schema': 'default'})))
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


def arm(m, who, op, res, ip=BAD, status='Success', props=None, agent='python-requests/2.32', corr=None):
    az.append(dict(t=at(m), who=who, op=op, res=SUB + res, ip=ip, status=status, props=props or {}, agent=agent, corr=corr or f'c{len(az)}'))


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
for i in range(10): arm(47 + i, PIPE, 'Microsoft.Resources/deployments/validate/action', f'Microsoft.Resources/deployments/p{i}', HOME, agent='Azure-CLI')
arm(58, OPS, 'Microsoft.Insights/diagnosticSettings/write', VAULT + 'kv1', HOME)
arm(59, OPS, 'Microsoft.Compute/virtualMachines/write', C + 'smartexport-1', HOME, agent='Smartexport/2')
SENTINEL_ONLY = [dict(t=at(60), who=OPS, op='Microsoft.Authorization/roleAssignments/write', res=SUB + RA + 'a3', ip=HOME, status=s, props=role(OWNER) if s == 'Start' else {}, agent='', corr='r3') for s in ('Start', 'Failure')]


def vault(m, who, item, ip=BAD, code=200, agent='curl/8'):
    kv.append(dict(t=at(m), who=who, uri=f'https://kv1.vault.azure.net/{item}?api-version=7.4', ip=ip, code=code, agent=agent))


for i in range(10): vault(i, EVIL, f'secrets/s{i}/0a1b')
for i in range(40): vault(i, 'app-sp', f'secrets/db/{i}', HOME)              # one secret, many versions and reads
for i in range(30): vault(i, 'lost-sp', f'secrets/s{i}', HOME, 403)           # refused, so nothing was read
for i in range(9): vault(i, 'job-sp', f'secrets/s{i}', HOME)


def azure():
    print('Azure: Defender XDR tables and Sentinel tables')
    xdr = [dict(Timestamp=r['t'], ReportId=f'r{i}', DataSource='Azure', OperationName=r['op'], ResourceId=r['res'], IPAddress=r['ip'], UserAgent=r['agent'], RawEventData={'status': r['status'], 'properties': r['props']}) for i, r in enumerate(az)]
    xdr += [dict(xdr[2], DataSource='AWS', IPAddress='192.0.2.99', ResourceId=f'x{i}') for i in range(5)]
    fill('CloudAuditEvents', dict(Timestamp='datetime', ReportId='string', DataSource='string', ActionType='string', OperationName='string', ResourceId='string', IPAddress='string', UserAgent='string', RawEventData='dynamic', AdditionalFields='dynamic'), xdr)
    # the Activity Log writes operation names in capitals
    fill('AzureActivity', dict(TimeGenerated='datetime', Caller='string', CallerIpAddress='string', OperationNameValue='string', ActivityStatusValue='string', _ResourceId='string', Properties='string', CorrelationId='string'),
         [dict(TimeGenerated=r['t'], Caller=r['who'], CallerIpAddress=r['ip'], OperationNameValue=r['op'].upper(), ActivityStatusValue=r['status'], _ResourceId=r['res'].lower(), Properties=json.dumps(r['props']), CorrelationId=r['corr']) for r in az + SENTINEL_ONLY])
    fill('CloudKeyVaultEvents', dict(Timestamp='datetime', ReportId='string', VaultName='string', AzureResourceId='string', RequestUri='string', IPAddress='string', HttpStatusCode='int', AccountObjectId='string', AccountApplicationId='string', UserAgentHeader='string'),
         [dict(Timestamp=r['t'], ReportId=f'k{i}', VaultName='kv1', AzureResourceId=SUB + VAULT + 'kv1', RequestUri=r['uri'], IPAddress=r['ip'], HttpStatusCode=r['code'], AccountObjectId=r['who'], AccountApplicationId=r['who'], UserAgentHeader=r['agent']) for i, r in enumerate(kv)])
    fill('AZKVAuditLogs', dict(TimeGenerated='datetime', _ResourceId='string', Id='string', RequestUri='string', CallerIpAddress='string', HttpStatusCode='int', Identity='dynamic', ClientInfo='string'),
         [dict(TimeGenerated=r['t'], _ResourceId=SUB + VAULT + 'kv1', Id=r['uri'].split('?')[0], RequestUri=r['uri'], CallerIpAddress=r['ip'], HttpStatusCode=r['code'], Identity={'claim': {'appid': r['who'], 'http://schemas.microsoft.com/identity/claims/objectidentifier': r['who']}}, ClientInfo=r['agent']) for r in kv])
    for id, r in RULES['azure'].items():
        ip = '198.51.100.31' if id == 'azure-named' else BAD
        a, b = kusto('query', r['xdr']), kusto('query', r['sentinel'])
        ok(a and all(x.get('IPAddress') == ip for x in a), f'{id}, Defender XDR: only the attacker', a)
        ok(all(x['Timestamp'] and x['ReportId'] for x in a), f'{id}, Defender XDR: has Timestamp and ReportId', a)
        ok(b and all(x.get('CallerIpAddress') == ip for x in b), f'{id}, Sentinel: only the attacker', b)
        entities(r, b)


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
    arn = {'IAMUser': f'arn:aws:iam::{ACC}:user/{who}', 'AssumedRole': f'arn:aws:sts::{ACC}:assumed-role/{who}', 'Root': f'arn:aws:iam::{ACC}:root'}[kind]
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


# ---------- Google Cloud ----------
gl = []
P = 'shop-prod'
SA, EDIT, DEV, APP = f'build@{P}.iam.gserviceaccount.com', f'deploy@{P}.iam.gserviceaccount.com', 'dev@example.com', f'app@{P}.iam.gserviceaccount.com'
G = '.googleapis.com'


def audit(m, who, service, method, res='projects/x', ip=BAD, code=None, req=None, sd=None, meta=None, agent='python-requests/2.32', data=False):
    gl.append(dict(t=at(m), who=who, service=service + G, method=method, res=res, ip=ip, code=code, req=req, sd=sd, meta=meta, agent=agent, log='data_access' if data else 'activity'))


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
# near misses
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


def gcp():
    print('Google Cloud: audit logs in Sentinel, in Observability Analytics and in the Logs Explorer')
    fill('GCPAuditLogs', dict(TimeGenerated='datetime', PrincipalEmail='string', ServiceName='string', MethodName='string', GCPResourceName='string', ProjectId='string', RequestMetadata='dynamic', Status='dynamic', Request='dynamic', ServiceData='dynamic', Metadata='dynamic'),
         [dict(TimeGenerated=r['t'], PrincipalEmail=r['who'], ServiceName=r['service'], MethodName=r['method'], GCPResourceName=r['res'], ProjectId=P, RequestMetadata={'callerIp': r['ip'], 'callerSuppliedUserAgent': r['agent']}, Status={} if r['code'] is None else {'code': r['code']},
               Request=r['req'] or {}, ServiceData=r['sd'] or {}, Metadata=r['meta'] or {}) for r in gl])
    db = duckdb.connect()
    db.execute('CREATE TABLE logs (timestamp TIMESTAMP, proto_payload STRUCT(audit_log STRUCT(service_name VARCHAR, method_name VARCHAR, resource_name VARCHAR, authentication_info STRUCT(principal_email VARCHAR), status STRUCT(code BIGINT), request JSON, service_data JSON)))')
    for r in gl:
        db.execute('INSERT INTO logs VALUES (?, ?)', [r['t'].replace('Z', ''), {'audit_log': {'service_name': r['service'], 'method_name': r['method'], 'resource_name': r['res'], 'authentication_info': {'principal_email': r['who']}, 'status': None if r['code'] is None else {'code': r['code']},
                                                      'request': json.dumps(r['req']) if r['req'] else None, 'service_data': json.dumps(r['sd']) if r['sd'] else None}}])
    entries = [dict(who=r['who'], logName=f"projects/{P}/logs/cloudaudit.googleapis.com%2F{r['log']}", protoPayload={'serviceName': r['service'], 'methodName': r['method'], 'resourceName': r['res'], 'requestMetadata': {'callerIp': r['ip'], 'callerSuppliedUserAgent': r['agent']},
                    **({'status': {'code': r['code']}} if r['code'] is not None else {}), **({'request': r['req']} if r['req'] else {}), **({'serviceData': r['sd']} if r['sd'] else {}), **({'metadata': r['meta']} if r['meta'] else {})}) for r in gl]
    for id, r in RULES['gcp'].items():
        w = 'named@example.com' if id == 'gcp-named' else SA
        a = kusto('query', r['sentinel'])
        ok(a and all(x['PrincipalEmail'] == w for x in a), f'{id}, Sentinel: only the attacker', a)
        entities(r, a)
        if 'sql' in r:
            q = db.execute(sqlglot.transpile(r['sql'].replace('`YOUR_PROJECT.YOUR_LINKED_DATASET._AllLogs`', 'logs'), read='bigquery', write='duckdb')[0])
            b = [dict(zip([c[0] for c in q.description], x)) for x in q.fetchall()]
            ok(b and all(x['who'] == w for x in b), f'{id}, SQL: only the attacker', b)
        if 'filter' in r:
            b = [e for e in entries if matches(r['filter'], e)]
            ok(b and all(x['who'] == w for x in b), f'{id}, filter: only the attacker', b)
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
    fill('AZKVAuditLogs', dict(TimeGenerated='datetime', _ResourceId='string', Id='string', RequestUri='string', CallerIpAddress='string', HttpStatusCode='int', Identity='dynamic', ClientInfo='string', Label='string'),
         [dict(TimeGenerated=e['time'], _ResourceId=e['resourceId'], RequestUri=e['properties'].get('requestUri', ''), Id=e['properties'].get('id', ''), CallerIpAddress=e['callerIpAddress'], HttpStatusCode=e['properties'].get('httpStatusCode'), Identity=e.get('identity') or {}, ClientInfo=e['properties'].get('clientInfo', ''), Label=e['label']) for e in kvs])
    r = RULES['azure']['azure-vault-harvest']['sentinel']
    print('  azure-vault-harvest:', [(x['AppId'], x['Items'], x['Addresses']) for x in kusto('query', r)], 'ordinary events alone:', kusto('query', r.replace('AZKVAuditLogs', "AZKVAuditLogs | where Label != 'attacker'", 1)))


if __name__ == '__main__':
    t = time.time()
    azure(), aws(), gcp()
    if len(sys.argv) > 1: replay(sys.argv[1])
    print(f'{failed} failed' if failed else 'all good', f'in {time.time() - t:.0f} s')
    sys.exit(bool(failed))
