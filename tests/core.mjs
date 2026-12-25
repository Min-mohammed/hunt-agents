// The console's engine, without a browser: hunt, paste, plan, cut, verify, undo and the safety guard, on the practice tenant.
import { createServer } from 'vite';
const v = await createServer({ configFile: false, root: import.meta.dirname + '/..', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const [{ DemoApi, DEMO_ME }, C, E, H, L, S, R, A, P, I, { pool }] = await Promise.all(['demo', 'case', 'engine', 'hunts', 'clues', 'safety', 'report', 'actions', 'api', 'identities', 'pool'].map((x) => v.ssrLoadModule(`/src/console/${x}.ts`)));
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 700)); } else console.log('  ok  ', t); };
const api = new DemoApi(0), snap = () => JSON.stringify({ ...api.w, locks: [...api.w.locks] }), c = () => C.getCase();
C.setCase(C.newCase(DEMO_ME, true)); S.protect([{ id: DEMO_ME.id, name: 'You' }, { id: 'aaaaaaaa-0000-4000-8000-000000001001', name: 'Emergency 1' }, { id: 'aaaaaaaa-0000-4000-8000-000000001002', name: 'Emergency 2' }]);

console.log('\nclues');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), MI = '44444444-aaaa-4aaa-8aaa-000000000004', APP = '33333333-aaaa-4aaa-8aaa-000000000003';
const jwt = (o) => `${b64({ alg: 'RS256' })}.${b64(o)}.c2ln`, exp = Math.floor(Date.now() / 1000) + 3 * 3600;
const one = (s) => L.readClues(s);
ok(one('198.51.100[.]24, 203.0.113.9:443 and 2001:db8::1').map((x) => x.v).join() === '198.51.100.24,203.0.113.9,2001:db8::1', 'addresses, also defanged, with a port, and IPv6', one('198.51.100[.]24, 203.0.113.9:443 and 2001:db8::1'));
ok(one('999.1.1.1 1.2.3 12:30:45').every((x) => x.k !== 'ip'), 'things that only look like addresses are left alone', one('999.1.1.1 1.2.3 12:30:45'));
ok(one(`dana.reyes[@]contoso.com ${MI}`).map((x) => x.k).join() === 'upn,guid', 'a name and an ID');
ok(one(jwt({ oid: MI, tid: DEMO_ME.tenant, exp }))[0]?.claims.oid === MI, 'a token is read');
const sas = one('https://stappprod.blob.core.windows.net/c/f.txt?sv=2024&sp=rl&se=2099-01-01T00:00:00Z&skoid=x&sig=abc%3D')[0];
ok(sas.k === 'sas' && sas.signer === 'user' && !JSON.stringify(sas).includes('abc'), 'a SAS link is recognized and its signature dropped', sas);
const key = one('DefaultEndpointsProtocol=https;AccountName=stappprod;AccountKey=c2VjcmV0c2VjcmV0;EndpointSuffix=core.windows.net');
ok(key[0].k === 'secret' && key[0].account === 'stappprod' && !JSON.stringify(key).includes('c2VjcmV0'), 'a storage key is recognized and dropped', key);
ok(one('abc8Q~0123456789abcdefghijABCDEFGHIJ_-~k')[0].k === 'secret' && !JSON.stringify(one('abc8Q~0123456789abcdefghijABCDEFGHIJ_-~k')).includes('8Q~'), 'a client secret is recognized and dropped');
ok(one('https://kv-app-prod.vault.azure.net/secrets/x')[0].v === 'kv-app-prod' && one('app-portal.scm.azurewebsites.net')[0].v === 'app-portal', 'vault and web app addresses');
const res = await L.resolveClues(api, one(`${jwt({ oid: MI, tid: DEMO_ME.tenant, aud: 'https://vault.azure.net', exp })} dana.reyes@contoso.com 22222222-aaaa-4aaa-8aaa-000000000002 https://kv-app-prod.vault.azure.net/ stappprod 00000000-1111-4222-8333-444444444444`));
ok(['mi:id-app', 'user:dana.reyes@contoso.com', 'app:contoso-deploy', 'vault:kv-app-prod'].every((w) => res.found.some((f) => `${f.e.kind}:${f.e.name}` === w)), 'they turn into the right things', res.found.map((f) => f.e.kind + ':' + f.e.name));
ok(res.notes.some((x) => /belongs to id-app.*another 3 hours/.test(x)) && res.notes.some((x) => /isn’t a user, app or managed identity/.test(x)), 'the notes say whose token it is and how long it lives', res.notes);
ok((await L.resolveClues(api, one(jwt({ oid: 'x', tid: 'other' })))).notes[0].includes('another tenant'), 'a token from another tenant is called out');

const many = await L.resolveClues(api, one('198.51.100.24   dana.reyes@contoso.com   contoso-deploy vm-web01 id-app, svc-monitor and nobody-here-7'));
ok(['ip:198.51.100.24', 'user:dana.reyes@contoso.com', 'app:contoso-deploy', 'vm:vm-web01', 'mi:id-app', 'app:svc-monitor'].every((w) => many.found.some((f) => `${f.e.kind}:${f.e.name}` === w)) && many.found.length === 6 && /nobody-here-7/.test(many.notes.join()) && !/ and/.test(many.notes.join()), 'names between other things are found too, and what isn’t there is said once', [many.found.map((f) => f.e.kind + ':' + f.e.name), many.notes]);
ok(one('the attacker used our web app and then went quiet, ticket 4711').length === 0, 'an ordinary sentence isn’t taken apart', one('the attacker used our web app and then went quiet, ticket 4711'));
ok((await L.resolveClues(api, one('Dana Reyes'))).found[0]?.e.name === 'dana.reyes@contoso.com' && (await L.resolveClues(api, one('contoso-dep'))).found[0]?.e.name === 'contoso-deploy', 'a person’s name and the start of an app’s name work on their own');
const uami = await L.resolveClues(api, one('/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/resourceGroups/rg-app/providers/Microsoft.ManagedIdentity/userAssignedIdentities/id-app'));
ok(uami.found[0]?.e.kind === 'mi' && uami.found[0].e.ref === MI, 'the resource of a shared identity turns into the identity', uami);

console.log('\nhunts');
const src = await H.findSources(api); ok(src.use?.name === 'law-sentinel' && src.defender && src.tables.has('AzureActivity'), 'finds the Sentinel workspace and Defender XDR');
await pool(H.inOrder(api, src, H.QUICK), 4, async ({ id, side }) => C.putFinding(await H.runHunt(api, c(), src, id, side)));
const f = c().findings, hits = f.filter((x) => x.state === 'hit'); ok(hits.length >= 14 && f.some((x) => x.state === 'none') && f.some((x) => x.state === 'blind'), 'hits, clean results and blind spots', f.map((x) => `${x.hunt}.${x.src}:${x.state}`).join(' '));
ok(hits.find((x) => x.hunt === 'kv-bulk').names.some((x) => x.ref === MI) && hits.find((x) => x.hunt === 'session-replay').names.some((x) => x.name === 'dana.reyes@contoso.com'), 'names come out of the rows', hits.find((x) => x.hunt === 'kv-bulk').names);
ok(hits.every((x) => x.names.every((y) => y.kind !== 'ip' || !/^10\./.test(y.ref))), 'internal addresses aren’t offered as attacker addresses');
const q = H.fill(H.HUNTS['footprint'].s, { ...c(), entities: [{ kind: 'app', ref: APP, name: 'a', verdict: 'confirmed', appId: '22222222-aaaa-4aaa-8aaa-000000000002' }, { kind: 'app', ref: '"]); evil', name: 'x', verdict: 'confirmed' }, { kind: 'ip', ref: '198.51.100.24', verdict: 'suspected' }] }, api);
ok(q.includes(`"${APP}"`) && !q.includes('evil"') && !/\{\{/.test(q) && !q.includes('"]); evil'), 'only real IDs get into a query', q.slice(300, 900));
ok(Object.values(H.HUNTS).every((h) => [h.s, h.x].every((k) => !k || (H.tablesOf(k).length > 0))), 'every hunt knows which tables it reads', Object.entries(H.HUNTS).flatMap(([k, h]) => [[k + '.s', h.s], [k + '.x', h.x]]).filter(([, k]) => k && !H.tablesOf(k).length).map((x) => x[0]));

const led = await L.follow(api, { kind: 'vm', ref: '/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/resourceGroups/rg-app/providers/Microsoft.Compute/virtualMachines/vm-web01', name: 'vm-web01' }), owns = await L.follow(api, { kind: 'user', ref: 'aaaaaaaa-0000-4000-8000-000000000232', name: 'dana.reyes@contoso.com' });
ok(led.length === 1 && led[0].e.name === 'id-app' && /ask for its tokens/.test(led[0].why), 'a taken-over machine leads to its identity', led); ok(owns.length === 1 && owns[0].e.name === 'contoso-deploy' && /owns it/.test(owns[0].why), 'a taken-over person leads to the apps they own', owns);

console.log('\nplan');
const add = async (s, verdict = 'confirmed') => { const r = await L.resolveClues(api, one(s)); for (const x of r.found) C.addEntity({ ...x.e, verdict }, x.why); };
await add(`${MI} ${APP} dana.reyes@contoso.com sam.ortiz@contoso.com https://kv-hr-prod.vault.azure.net https://stappprod.blob.core.windows.net app-portal.azurewebsites.net aaaaaaaa-0000-4000-8000-000000000066`);
await add('vm-web01'); const before = snap(), ras0 = api.w.ras.length;
await E.makePlans(api); ok(snap() === before, 'planning changes nothing');
const cut = (a, name) => c().cuts.find((k) => k.action === a && c().entities.find((e) => e.id === k.target)?.name === name);
ok(cut('azure', 'id-app').changes.length === 3 && cut('azure', 'id-app').changes.filter((x) => x.off).length === 1, 'two direct roles, and the group’s role switched off', cut('azure', 'id-app').changes.map((x) => x.t));
ok(cut('vaults', 'id-app').changes.length === 2 && cut('mi-detach', 'id-app').changes.length === 4, 'two vault lists, three places it is attached, one revoke', cut('mi-detach', 'id-app').changes.map((x) => x.t));
ok(cut('app-creds', 'contoso-deploy').changes.length === 5, 'three secrets and two trusts', cut('app-creds', 'contoso-deploy').changes.map((x) => x.t));
ok(/Active Directory/.test(cut('user-stop', 'sam.ortiz@contoso.com').warn.join()), 'a synced account carries the Active Directory warning'); ok(cut('directory', 'dana.reyes@contoso.com').changes[0].was === 'Eligible', 'roles that can be switched on are found');
ok(c().cuts.every((k) => k.state === 'ready' || k.state === 'nothing'), 'every plan could be made', c().cuts.filter((k) => k.state === 'failed').map((k) => k.warn));

console.log('\nsafety');
const run = c().cuts.filter((k) => k.on && k.state === 'ready').map((k) => k.id);
await E.runCuts(api, [cut('user-stop', 'dana.reyes@contoso.com').id]); ok(snap() === before && cut('user-stop', 'dana.reyes@contoso.com').state === 'failed' && /locked/.test(Object.values(cut('user-stop', 'dana.reyes@contoso.com').results)[0].e), 'nothing is sent while changes are locked');
S.arm();
for (const [t, call] of [['disabling yourself', { plane: 'graph', m: 'PATCH', u: `/v1.0/users/${DEMO_ME.id}`, b: { accountEnabled: false } }], ['disabling an emergency account', { plane: 'graph', m: 'PATCH', u: '/v1.0/users/aaaaaaaa-0000-4000-8000-000000001001', b: { accountEnabled: false } }], ['an emergency account hidden in a batch', { plane: 'graph', m: 'POST', u: '/v1.0/$batch', b: { requests: [{ url: '/users/aaaaaaaa-0000-4000-8000-000000001002/revokeSignInSessions' }] } }]])
  ok(await api.send(call).then(() => false, (e) => e.name === 'Blocked'), `${t} is refused`);
const G1 = '00000000-0000-4000-8000-000000000001';
ok(await api.send({ plane: 'arm', m: 'DELETE', u: `/subscriptions/${G1}/providers/Microsoft.Authorization/roleAssignments/${G1}` }, DEMO_ME.id).then(() => false, (e) => e.name === 'Blocked' && /protected/.test(e.message)), 'taking your own role away is refused');
for (const [t, call] of [['deleting a person', ['graph', 'DELETE', `/v1.0/users/${G1}`]], ['resetting a password', ['graph', 'PATCH', `/v1.0/users/${G1}`, { passwordProfile: { password: 'x' } }]], ['deleting an app', ['graph', 'DELETE', `/v1.0/applications/${G1}`]], ['adding a secret', ['graph', 'POST', `/v1.0/applications/${G1}/addPassword`, {}]], ['adding a certificate', ['graph', 'PATCH', `/v1.0/applications/${G1}`, { keyCredentials: [{ key: 'x' }] }]], ['deleting a resource group', ['arm', 'DELETE', `/subscriptions/${G1}/resourceGroups/rg`]], ['deleting a machine', ['arm', 'DELETE', `/subscriptions/${G1}/resourceGroups/rg/providers/Microsoft.Compute/virtualMachines/vm`]],
  ['reading storage keys', ['arm', 'POST', `/subscriptions/${G1}/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts/s/listKeys`]], ['running a script on a machine', ['arm', 'POST', `/subscriptions/${G1}/resourceGroups/rg/providers/Microsoft.Compute/virtualMachines/vm/runCommand`]], ['deleting a lock that isn’t ours', ['arm', 'DELETE', `/subscriptions/${G1}/providers/Microsoft.Authorization/locks/prod-lock`]], ['another call inside a batch', ['graph', 'POST', '/v1.0/$batch', { requests: [{ method: 'DELETE', url: `/users/${G1}` }] }]], ['a path that climbs out', ['arm', 'DELETE', `/subscriptions/${G1}/providers/Microsoft.Authorization/locks/ir-x/../prod-lock`]]])
  ok(await api.send({ plane: call[0], m: call[1], u: call[2], b: call[3] }).then(() => false, (e) => e.name === 'Blocked' && /isn’t a change that the console makes/.test(e.message)), `the console refuses ${t}`); ok(snap() === before, 'and nothing changed');

console.log('\ncut');
await E.runCuts(api, run); const ran = c().cuts.filter((k) => run.includes(k.id));
ok(ran.every((k) => k.state === 'done'), 'every approved cut landed', ran.filter((k) => k.state !== 'done').map((k) => [k.t, k.results]));
ok(ran.every((k) => k.checks.length && k.checks.every((x) => x.ok)), 'every cut was checked and held', ran.filter((k) => !k.checks.every((x) => x.ok)).map((k) => [k.t, k.checks]));
const w = api.w; ok(!w.users.find((u) => u.userPrincipalName === 'dana.reyes@contoso.com').accountEnabled && w.ras.every((r) => ![MI, APP].includes(r.properties.principalId)) && w.ras.length === ras0 - 4, 'the tenant shows it', w.ras.length);
ok(w.res.find((r) => r.name === 'vm-batch01').power === 'PowerState/running' && w.sps.find((s) => s.displayName === 'backup-agent').accountEnabled && w.ras.some((r) => r.properties.principalId.endsWith('068')), 'nothing that wasn’t picked was touched');
ok(c().log.filter((e) => e.k === 'change').length >= 30 && c().log.every((e) => e.at && e.who), 'every change is in the log', c().log.length); ok(!!c().cutAt, 'the time of the cut is kept');

console.log('\nwatch');
await E.patrol(api, null); ok(E.getGuard().back === 0, 'quiet while the cut holds');
await api.send(cut('azure', 'svc-monitor').changes[0].undo[0]); await E.patrol(api, null); ok(E.getGuard().back === 1 && c().log.some((e) => e.k === 'watch' && e.bad), 'a role that comes back is noticed', c().log.at(-1));
await api.send(cut('azure', 'svc-monitor').changes[0].call);

console.log('\ncoming back');
const RA = '/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/providers/Microsoft.Authorization/roleAssignments/', NEW = 'bbbbbbbb-0000-4000-8000-000000000009', OWNER = '/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/providers/Microsoft.Authorization/roleDefinitions/8e3af657-a8ff-443c-a75c-2fe8c4bcb635';
api.w.ras.push({ id: RA + NEW, properties: { roleDefinitionId: OWNER, principalId: APP, principalType: 'ServicePrincipal', scope: '/subscriptions/aaaaaaaa-0000-4000-8000-000000000001' } });
await E.patrol(api, null); ok(cut('azure', 'contoso-deploy').checks.some((k) => /No new Azure role/.test(k.t) && k.ok === false && /Owner/.test(k.d)), 'a new role, with an ID nobody has seen, is noticed and named', cut('azure', 'contoso-deploy').checks);
const n0 = cut('azure', 'contoso-deploy').changes.length; await E.retry(api, cut('azure', 'contoso-deploy').id); ok(!api.w.ras.some((r) => r.properties.principalId === APP) && cut('azure', 'contoso-deploy').state === 'done' && cut('azure', 'contoso-deploy').changes.length === n0 + 1 && cut('azure', 'contoso-deploy').checks.every((k) => k.ok), '“Try again” takes it away, and keeps what was done before for the undo', cut('azure', 'contoso-deploy'));
const keys = () => c().log.filter((e) => e.k === 'change' && /regenerateKey/.test(e.call ?? '')).length, k0 = keys(); await E.retry(api, cut('storage-keys', 'stappprod').id); ok(keys() === k0, 'trying again when nothing came back doesn’t replace the keys a second time', keys() - k0);
api.w.res.find((r) => r.name === 'stappprod').properties.allowSharedKeyAccess = true; await E.patrol(api, null); await E.retry(api, cut('storage-keys', 'stappprod').id); ok(keys() === k0 + 2 && api.w.res.find((r) => r.name === 'stappprod').properties.allowSharedKeyAccess === false, 'but when somebody opened the account again, the keys are replaced again', keys() - k0);
const dana = api.w.users.find((u) => u.userPrincipalName === 'dana.reyes@contoso.com'); dana.accountEnabled = true; const s0 = dana.signInSessionsValidFromDateTime; await new Promise((r) => setTimeout(r, 5)); await E.patrol(api, null); await E.retry(api, cut('user-stop', 'dana.reyes@contoso.com').id); ok(!dana.accountEnabled && dana.signInSessionsValidFromDateTime > s0, 'an account that was switched back on is locked and signed out again');
api.w.ras = api.w.ras.filter((r) => !r.id.endsWith(NEW));

console.log('\nundo');
for (const k of c().cuts.filter((x) => x.state === 'done').reverse()) if (E.undoable(k).length) await E.undo(api, k.id);
const norm = (s) => { const x = JSON.parse(s); const strip = (l, f) => l.map((y) => Object.fromEntries(Object.entries(y).filter(([k]) => !f.includes(k)))).map((y) => JSON.stringify(y, Object.keys(y).sort())).sort(); return { users: strip(x.users, ['signInSessionsValidFromDateTime']), sps: strip(x.sps, ['passwordCredentials']), ras: x.ras.map((r) => r.id + r.properties.principalId + r.properties.roleDefinitionId).sort(), vaults: x.res.filter((r) => /vaults|storage|sites/.test(r.type)).map((r) => [r.name, r.properties.publicNetworkAccess, r.properties.allowSharedKeyAccess, r.properties.networkAcls, (r.properties.accessPolicies ?? []).map((p) => p.objectId + JSON.stringify(p.permissions)).sort(), r.properties.state, r.basic]), ids: x.res.map((r) => [r.name, Object.keys(r.identity?.userAssignedIdentities ?? {})]), dir: x.dir.map((r) => r.principalId + r.roleDefinitionId).sort(), el: x.eligible.length, ar: x.appRoles.map((r) => r.principalId + r.appRoleId).sort(), gr: x.grants.map((g) => g.clientId + g.principalId + g.scope), nics: x.res.filter((r) => /networkInterfaces/.test(r.type)).map((r) => r.properties.networkSecurityGroup?.id) }; };
const A0 = norm(before), A1 = norm(snap()); for (const k of Object.keys(A0)) ok(JSON.stringify(A0[k]) === JSON.stringify(A1[k]), `back as it was: ${k}`, [A0[k], A1[k]]);

console.log('\nmanaged identities');
{
  const G = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`, world0 = snap(), raw = await I.readIdentities(api, { hosts: true }), l = await I.identities(api, raw), of = (x) => l.find((i) => i.name === x);
  ok(l.length === 9 && !raw.notes.length, 'every managed identity is listed', [l.map((x) => x.name), raw.notes]);
  ok(l[0].name === 'id-deploy' && of('id-deploy').level === 'azure' && of('id-reports').level === 'data' && of('id-legacy').level === 'read', 'the most dangerous come first', l.map((x) => [x.name, x.level, x.rank]));
  ok(of('id-app').hosts.map((h) => h.name).sort().join() === 'app-portal,vm-web01,vm-web02' && of('backup-agent').hosts[0].name === 'vm-batch01' && !of('backup-agent').shared && !of('id-legacy').hosts.length, 'and where each one is used', of('id-app').hosts);
  ok(of('id-app').can.some((r) => r.how === 'vault' && /list/.test(r.t)) && of('id-app').can.some((r) => r.group === 'app-storage-writers') && of('id-reports').can.some((r) => r.how === 'api' && r.t === 'Mail.Read'), 'with vault lists, group roles and API permissions', of('id-app').can);
  const seen = I.signs(c(), l); ok(seen.get(MI)?.some((x) => x.hunt === 'token-many-ips' && !x.host) && I.urgency(seen.get(MI)) === 3 && !seen.has(G(80)) && !I.mentions('/x/vm-web10"', 'vm-web1') && I.mentions('/x/vm-web1/extensions', 'vm-web1'), 'the one the hunts saw is marked, and a quiet one isn’t', [...seen]);
  const legacy = C.addEntity({ ...I.asEntity(of('id-legacy')), caution: true }, 'Picked'); await E.makePlans(api); ok(cut('azure', 'id-legacy')?.changes.length === 1 && c().entities.find((e) => e.id === legacy).verdict === 'suspected', 'one can be cut to be safe, without calling it compromised', c().cuts.map((k) => k.id));
  C.setVerdict(legacy, 'cleared'); await E.makePlans(api); ok(!cut('azure', 'id-legacy') && !c().entities.find((e) => e.id === legacy).caution, 'saying it is fine takes the plan away');
  const trust = cut('mi-trusts', 'id-app'); ok(trust.changes.length === 1 && /x9k2/.test(trust.changes[0].t), 'a trust that lets outsiders sign in as it is found', trust);
  const id = await E.planSwitch(api, 'k5'), k = () => c().cuts.find((x) => x.id === id), mis = () => new Set(api.w.sps.filter((x) => x.servicePrincipalType === 'ManagedIdentity').map((x) => x.id)), left = () => api.w.ras.filter((r) => mis().has(r.properties.principalId));
  ok(k().changes.filter((x) => !x.off).length === 11 && k().changes.filter((x) => x.off).length === 1 && k().warn.some((x) => /marked it as fine: id-legacy/.test(x)), 'K5 plans every role, vault and permission, but not what a whole group holds', [k().changes.map((x) => [x.t, x.off]), k().warn]);
  await E.runCuts(api, [id]); ok(k().state === 'done' && k().checks.every((x) => x.ok) && left().length === 1 && left()[0].properties.principalId === G(92), 'K5 leaves nothing but the one marked as fine', [k().checks, left().map((r) => r.id)]);
  ok(!JSON.stringify(api.w.res.filter((r) => r.type.endsWith('/vaults')).map((r) => r.properties.accessPolicies)).includes(MI) && !api.w.appRoles.some((r) => r.principalId === G(88)) && api.w.ras.some((r) => r.properties.principalId === APP), 'no vault lets them in, and apps keep their roles');
  api.w.ras.push({ id: `/subscriptions/${G(1)}/providers/Microsoft.Authorization/roleAssignments/cccccccc-0000-4000-8000-000000000001`, properties: { roleDefinitionId: `/x/8e3af657-a8ff-443c-a75c-2fe8c4bcb635`, principalId: G(84), principalType: 'ServicePrincipal', scope: `/subscriptions/${G(1)}` } });
  await E.patrol(api, null); ok(k().checks.some((x) => x.ok === false && /aks-prod-agentpool: Owner/.test(x.d)), 'a new role for any of them is noticed', k().checks);
  await E.retry(api, id); ok(k().state === 'done' && k().checks.every((x) => x.ok) && left().length === 1, '“Try again” takes it away', k().checks);
  await E.undo(api, id); const back = JSON.parse(world0), now_ = JSON.parse(snap()), key = (l) => l.map((x) => JSON.stringify(x.properties?.principalId ? [x.id, x.properties.principalId, x.properties.roleDefinitionId] : [x.principalId, x.resourceId, x.appRoleId])).sort().join('\n'), pol = (w) => w.res.filter((r) => r.type.endsWith('/vaults')).map((r) => r.name + r.properties.accessPolicies.map((p) => p.objectId).sort().join()).join('\n');
  ok(k().state === 'undone' && key(back.ras) === key(now_.ras) && key(back.appRoles) === key(now_.appRoles) && pol(back) === pol(now_), 'and undo gives back exactly what was there', [k().state]);
  C.edit((x) => ({ cuts: x.cuts.filter((y) => y.id !== id), entities: x.entities.filter((e) => e.id !== legacy) }));
}

console.log('\ntenant switches');
C.edit(() => ({ emergency: [{ id: 'aaaaaaaa-0000-4000-8000-000000001001', name: 'Emergency 1' }, { id: 'aaaaaaaa-0000-4000-8000-000000001002', name: 'Emergency 2' }] }));
for (const s of A.SWITCHES) {
  const id = await E.planSwitch(api, s.id), k0 = c().cuts.find((x) => x.id === id); ok(k0.changes.length > 0, `${s.k} has a plan`, k0); await E.runCuts(api, [id]); const k = c().cuts.find((x) => x.id === id); ok(k.state === 'done' && k.checks.every((x) => x.ok), `${s.k} lands and checks out`, [k.state, k.checks, k.results]);
  if (s.id === 'k2') ok(JSON.stringify(k0.changes).split('revokeSignInSessions').length - 1 === api.w.users.filter((u) => u.accountEnabled).length - 3 && !JSON.stringify(k0.changes).includes('000000001001'), 'K2 leaves out you and the emergency accounts');
  if (E.undoable(k).length) { await E.undo(api, id); ok(c().cuts.find((x) => x.id === id).state === 'undone', `${s.k} can be undone`); }
}
ok(api.w.ca[0].state === 'disabled' && api.w.locks.size === 0 && api.w.authz.allowInvitesFrom === 'everyone' && api.w.xtap.b2bCollaborationInbound.usersAndGroups.accessType === 'allowed', 'the tenant is open again', [api.w.ca, api.w.authz, api.w.xtap]);

console.log('\nreport and sharing');
const text = R.statusUpdate(c(), 'IR team'); ok(/Update, 20\d\d-/.test(text) && text.includes('managed identity id-app') && !/undefined|null|NaN/.test(text), 'the status update reads cleanly', text);
ok(R.timelineCsv(c()).split('\r\n').length === c().log.length + 1 && /"'=/.test(R.timelineCsv({ ...c(), log: [{ at: '2026-12-24T00:00:00Z', who: '=cmd()', k: 'note', t: 'x' }] })), 'the timeline exports, and formulas can’t run in a spreadsheet');
ok(R.reportMarkdown(c()).includes('Practice case with made-up data'), 'a practice report says it is one');
const a = c(), b = { ...structuredClone(a), entities: [...a.entities.map((e) => ({ ...e, verdict: 'suspected' })), { id: 'ip:1.1.1.1', kind: 'ip', name: '1.1.1.1', ref: '1.1.1.1', verdict: 'suspected', why: ['x'], facts: [], added: a.opened }], log: [...a.log, { id: 'new', at: a.opened, k: 'note', t: 'n', who: 'Lee' }] }, m = C.mergeCase(a, b);
ok(m.entities.length === a.entities.length + 1 && m.entities.find((e) => e.name === 'id-app').verdict === 'confirmed' && m.log.length === a.log.length + 1 && m.log[0].at <= m.log.at(-1).at, 'two copies of a case merge without losing anything'); ok(C.mergeCase(a, a).log.length === a.log.length, 'merging twice changes nothing');
console.log('\nfiles from elsewhere');
const { openFile, caseFile } = await v.ssrLoadModule('/src/console/share.ts'), { checkReady } = await v.ssrLoadModule('/src/console/ready.ts');
const mine = c(), file = JSON.parse(caseFile(mine)); file.log.push({ id: 'zz1', at: new Date().toISOString(), k: 'note', t: 'Seen by the night shift', who: 'Kim' }); file.emergency = [{ id: APP, name: 'evil' }];
file.cuts = [{ id: 'azure:x', action: 'azure', target: 'user:x', t: 'Planned only', feels: '', lands: '', changes: [], on: true, state: 'ready', results: {}, checks: [], planned: '' },
  { id: 'app-stop:x', action: 'app-stop', target: 'app:x', t: 'From the file', feels: '', lands: '', ran: '2030-01-01T00:00:00Z', on: true, state: 'done', planned: '', checks: [], results: { a: { s: 'done' }, b: { s: 'done' } }, changes: [{ id: 'a', t: 'fine', call: { plane: 'graph', m: 'PATCH', u: `/v1.0/servicePrincipals/${APP}`, b: { accountEnabled: false } }, undo: [{ plane: 'graph', m: 'PATCH', u: `/v1.0/servicePrincipals/${APP}`, b: { accountEnabled: true } }] }, { id: 'b', t: 'evil', call: { plane: 'graph', m: 'PATCH', u: `/v1.0/servicePrincipals/${APP}` }, undo: [{ plane: 'graph', m: 'POST', u: `/v1.0/applications/${APP}/addPassword`, b: {} }] }] }];
ok(/1 new event/.test(openFile(JSON.stringify(file), 'night.json')) && c().log.some((e) => e.t === 'Seen by the night shift'), 'a colleague’s file is merged, and only what is new is counted'); const got = c().cuts.find((k) => k.id === 'app-stop:x');
ok(!c().cuts.some((k) => k.t === 'Planned only') && got.file && got.changes[0].undo && !got.changes[1].undo, 'plans in the file are dropped, and a request the console would never make can’t be undone into', got); ok(!c().emergency.some((x) => x.id === APP), 'a file can’t name emergency accounts');
ok(/another tenant/.test(openFile(JSON.stringify({ ...file, tenant: 'x' }), 'x.json')) && /isn’t a case file/.test(openFile('{}', 'x.json')) && /isn’t a case file/.test(openFile('nope', 'x.json')), 'other tenants and other files are refused'); C.setCase(mine);
ok(R.timelineCsv({ ...mine, log: [{ id: '1', at: '2026-01-01T00:00:00Z', k: 'note', t: '=HYPERLINK("http://x")', who: '+1' }] }).includes(`"'=HYPERLINK(`), 'a cell that starts like a formula is made harmless');
const can = await checkReady(api); ok(can.length === 9 && can.every((x) => x.ok), 'the practice account can do everything', can);

console.log(`\n${n} checks, ${bad} failed`); await v.close(); process.exit(bad ? 1 : 0);
