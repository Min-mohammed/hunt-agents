# Runs "What can this name still do?" of content/51-prove.md with Microsoft's own az program against a made-up tenant. See README.md
import copy, json, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); PY = os.environ.get('AZ_PYTHON', sys.executable); ROOT = tempfile.mkdtemp(prefix='open-'); os.mkdir(ROOT + '/bin')
open(ROOT + '/bin/az', 'w').write(f'#!/bin/sh\nexec "{PY}" -W ignore "{HERE}/az_sim.py" "$@"\n'); os.chmod(ROOT + '/bin/az', 0o755)
md = open(HERE + '/../../content/51-prove.md', encoding='utf-8').read()
S = re.search(r'^```azurecli [^\n]*title="What can this name still do\?"\n(.*?)^```$', md, re.S | re.M)[1]
ID = 'AAAAAAAA-1111-2222-3333-444444444444'; low = ID.lower(); G1 = '99999999-1111-2222-3333-444444444444'; X = '77777777-1111-2222-3333-444444444444'; CUT = '2026-12-01T10:00:00Z'
SUBS = '/subscriptions'; S1, S2, S3 = [f'/subscriptions/s{i}/providers/Microsoft.' for i in (1, 2, 3)]
RA, RE, KV = 'Authorization/roleAssignments', 'Authorization/roleEligibilityScheduleInstances', 'KeyVault/vaults'
DRA, DRE = '/roleManagement/directory/roleAssignments', '/roleManagement/directory/roleEligibilityScheduleInstances'
def az(p, scope='/subscriptions/s1'): return {'properties': {'principalId': p, 'roleDefinitionId': '/x/roleDefinitions/role-' + p[:4], 'scope': scope}}
def ent(p, n): return {'principalId': p, 'roleDefinitionId': 'r', 'roleDefinition': {'displayName': n}}
def user(**k):
    return {'me': {'@odata.type': '#microsoft.graph.user', 'id': ID, 'userPrincipalName': "o'neil@contoso.com"}, 'groups': [G1],
            'one': {f'/users/{ID}': {'accountEnabled': False, 'onPremisesSyncEnabled': None, 'signInSessionsValidFromDateTime': '2026-12-01T10:05:00Z', **k}},
            'lists': {SUBS: [{'subscriptionId': f's{i}', 'displayName': f'Sub {i} (a b)'} for i in (1, 2, 3)],
                      # other people's rights, which must never be counted
                      S1 + RA: [az(X)] * 3, DRA: [ent(X, 'Global Administrator')] * 3, S2 + KV: [{'name': 'kv-x', 'properties': {'accessPolicies': [{'objectId': X}]}}, {'name': 'kv-rbac', 'properties': {}}]}}
def app(kind='Application', **k):
    d = user(); d['me'] = {'@odata.type': '#microsoft.graph.servicePrincipal', 'id': ID, 'displayName': 'Pay "app" $(x)'}
    d['one'] = {f'/servicePrincipals/{ID}': {'appId': 'a1', 'accountEnabled': False, 'servicePrincipalType': kind, 'passwordCredentials': [], 'keyCredentials': [], **k}}
    d['lists']['/applications'] = [{'id': 'o1', 'passwordCredentials': [], 'keyCredentials': []}]; return d
def has(d, where, *rows): d = copy.deepcopy(d); d['lists'][where] = d['lists'].get(where, []) + list(rows); return d
def no(d, *w, key='deny'): return {**d, key: list(w)}
def run(d, sid=ID, cut=CUT, strict=False):
    D = tempfile.mkdtemp(dir=ROOT); json.dump(d, open(D + '/t.json', 'w')); open(D + '/calls', 'w')
    s = S.replace('<object-id>', sid).replace('<YYYY-MM-DDTHH:MM:SSZ>', cut)
    r = subprocess.run(['bash', '-c', s], cwd=D, text=True, capture_output=True, stdin=subprocess.DEVNULL, env={**os.environ, 'PATH': ROOT + '/bin:' + os.environ['PATH'], 'TENANT': D + '/t.json', 'CALLS': D + '/calls', 'AZURE_CORE_COLLECT_TELEMETRY': 'no', 'AZURE_CONFIG_DIR': D + '/cfg'})
    return r.stdout + r.stderr, open(D + '/calls').read(), os.listdir(D)
V = {"IT CAN'T SIGN IN, BUT": 'left', 'NOT CONTAINED': 'open', 'NOTHING FOUND OPEN, BUT': 'gaps', 'NOTHING FOUND OPEN for': 'clean', 'STOPPED': 'stopped'}
W = [ # name, tenant, verdict, what must be there, what must not
 ('a person who is cut off', user(), 'clean', ["Checking o'neil@contoso.com", 'the account is disabled', 'no Azure role in Sub 3 (a b)'], ['OPEN  ', 'NOT READ', 'role-7777']),
 ('a person who can sign in', user(accountEnabled=True), 'open', ['OPEN      the account can sign in', '1 still open, 0 left, 0 not read'], []),
 ('sessions from before the cut', user(signInSessionsValidFromDateTime='2026-12-01T09:59:59Z'), 'open', ['sessions were not ended'], []),
 ('no session date', user(signInSessionsValidFromDateTime=None), 'gaps', ['NOT READ  when its sessions'], ['sessions from before']),
 ('an account from Active Directory', user(onPremisesSyncEnabled=True), 'gaps', ['NOT READ  Active Directory'], []),
 ('a role on the second page, in the other letter case', has(user(), S1 + RA, az(low, '/subscriptions/s1/resourceGroups/a b')), 'left', ['LEFT      Azure role in Sub 1 (a b): role-aaaa on /subscriptions/s1/resourceGroups/a b'], ['through the group']),
 ('a role through a group, in the last subscription', has(user(), S3 + RA, az(G1)), 'left', ['Azure role in Sub 3 (a b): role-9999 on /subscriptions/s1, through the group ' + G1], []),
 ('an Azure role to switch on', has(user(), S2 + RE, az(ID)), 'left', ['Azure role that it can switch on in Sub 2'], []),
 ('an administrator role', has(user(), DRA, ent(ID, 'User Administrator')), 'left', ['administrator role: User Administrator'], ['Global Administrator']),
 ('an administrator role to switch on, through a group', has(user(), DRE, ent(G1, 'Global Reader')), 'left', ['that it can switch on: Global Reader, through the group'], []),
 ('a vault list', has(user(), S2 + KV, {'name': 'kv-pay', 'properties': {'accessPolicies': [{'objectId': X}, {'objectId': low}]}}), 'left', ['vault access list in Sub 2 (a b): kv-pay'], ['kv-x']),
 ('an app that this person allowed', has(user(), f'/users/{ID}/oauth2PermissionGrants', {'clientId': 'c1', 'scope': 'Mail.Read'}), 'left', ['app allowed by this person: c1 with Mail.Read'], []),
 ('groups refused', no(user(), 'getMemberGroups'), 'gaps', ['NOT READ  its groups'], []),
 ('administrator roles to switch on refused', no(user(), 'directory/roleEligib'), 'gaps', ['Privileged Identity Management'], ['no administrator role that it can switch on']),
 ('roles of one subscription refused', no(user(), 's2/providers/Microsoft.Authorization/roleAssignments'), 'gaps', ['NOT READ  Azure roles in Sub 2', 'no Azure role in Sub 1'], ['no Azure role in Sub 2']),
 ('the second page refused', no(user(), S1 + RA, key='denySecond'), 'gaps', ['NOT READ  Azure roles in Sub 1'], ['no Azure role in Sub 1']),
 ('vaults refused', no(user(), 'KeyVault'), 'gaps', ['NOT READ  vault access lists in Sub 1'], []),
 ('subscriptions refused', no(user(), '/subscriptions'), 'gaps', ["You can't see any subscription"], ['Azure role in']),
 ('no subscription to see', {**user(), 'lists': {}}, 'gaps', ["You can't see any subscription"], []),
 ('the person refused', no(user(), f'/users/{ID}'), 'gaps', ['NOT READ  whether the account', 'NOT READ  apps that'], ['disabled']),
 ('open and unread at once', no(user(accountEnabled=True), 'KeyVault'), 'open', ['1 still open, 0 left, 3 not read'], []),
 ('a right while the person can sign in', has(user(accountEnabled=True), S1 + RA, az(ID)), 'open', ['OPEN      Azure role in Sub 1', '2 still open, 0 left'], ['LEFT  ']),
 ('a right while sessions still live', has(user(signInSessionsValidFromDateTime='2026-12-01T09:00:00Z'), S1 + RA, az(ID)), 'open', ['OPEN      Azure role in Sub 1'], ['LEFT  ']),
 ('a right left and a part unread', no(has(user(), S1 + RA, az(ID)), 'KeyVault'), 'gaps', ['3 not read, 1 left'], []),
 ('an app that is cut off', app(), 'clean', ['Checking Pay "app" $(x)', 'the app is disabled', 'no secret or certificate', 'no federated trust'], ['OPEN  ']),
 ('an app that can sign in', app(accountEnabled=True), 'open', ['OPEN      the app can sign in'], []),
 ('a secret on the app and one on its registration', (lambda d: (d['lists'].update({'/applications': [{'id': 'o1', 'passwordCredentials': [{'displayName': 'old', 'endDateTime': 'E1'}], 'keyCredentials': []}]}), d)[1])(app(keyCredentials=[{'keyId': 'k9', 'displayName': None, 'endDateTime': 'E2'}])), 'left', ['old, valid until E1', 'k9, valid until E2', 'ARE LEFT: 2.'], []),
 ('a secret on the app alone', app(passwordCredentials=[{'keyId': 'k8', 'displayName': None, 'endDateTime': 'E3'}]), 'left', ['k8, valid until E3', 'ARE LEFT: 1.'], []),
 ('a federated trust', has(app(), '/applications/o1/federatedIdentityCredentials', {'name': 'gh', 'subject': 'repo:a/b'}), 'left', ['federated trust: gh for repo:a/b'], []),
 ('a permission on an API', has(app(), f'/servicePrincipals/{ID}/appRoleAssignments', {'appRoleId': 'ar1', 'resourceDisplayName': 'Microsoft Graph'}), 'left', ['ar1 on Microsoft Graph'], []),
 ('a permission to act for people', has(app(), f'/servicePrincipals/{ID}/oauth2PermissionGrants', {'scope': 'Files.Read'}), 'left', ['act for people: Files.Read'], []),
 ('an app registered elsewhere', {**app(), 'lists': {**app()['lists'], '/applications': []}}, 'gaps', ['in the tenant where the app is registered'], []),
 ('the registration refused', no(app(), '/applications'), 'gaps', ['NOT READ  its app registration'], []),
 ('a managed identity', app('ManagedIdentity', accountEnabled=True), 'gaps', ['NOT READ  machines that can ask'], ['the app can sign in']),
 ('a managed identity with a role', has(app('ManagedIdentity'), S1 + RA, az(ID)), 'open', ['Azure role in Sub 1'], []),
 ('a name that was deleted, with a role left behind', {**has(user(), S1 + RA, az(ID)), 'me': None}, 'left', ["isn't in this directory any more", 'Azure role in Sub 1'], []),
 ('directory refused', no(user(), 'getByIds'), 'stopped', ['Are you signed in'], ['closed', 'NOTHING'])]
bad = n = 0
def ok(c, t, i=''):
    global bad, n; n += 1; bad += not c; print('  ok  ' if c else '  FAIL', t, '' if c else i)
with ThreadPoolExecutor(int(os.environ.get('J', os.cpu_count() or 2))) as ex:
    R = [(*w, ex.submit(run, w[1])) for w in W]
    stop = [(t, ex.submit(run, user(), *a)) for t, a in [('no name filled in', ('<object-id>',)), ('no time filled in', (ID, '<YYYY-MM-DDTHH:MM:SSZ>')), ('a time in the future', (ID, '2099-01-01T00:00:00Z'))]]
    for name, _, verdict, yes, never, f in R:
        out, calls, files = f.result(); v = [V[k] for k in V if re.search('^' + re.escape(k), out, re.M)]
        ok(v == [verdict], f'{name}: {verdict}', f'{v}\n{out}'); ok(all(x in out for x in yes) and not any(x in out for x in never), f'{name}: says so', out)
        ok(all(l.startswith('GET ') or (l.startswith('POST ') and re.search(r'/getByIds |/getMemberGroups ', l)) for l in calls.splitlines() if 'azcliprod.' not in l) and 'rror' not in out and set(files) <= {'t.json', 'calls', 'cfg'}, f'{name}: only reads, no stray error, no file left', out + calls)
    for t, f in stop: o, calls, _ = f.result(); ok(o.startswith('STOPPED') and o.count('\n') == 1 and not calls, f'{t}: stops before it asks anything', o)
print(f'\n{bad} of {n} FAILED' if bad else f'\nall {n} passed'); sys.exit(bad > 0)
