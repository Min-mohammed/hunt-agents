// The console's engine, without a browser: hunt, paste, plan, cut, verify, undo and the safety guard, on the practice tenant.
import { createServer } from 'vite';
const v = await createServer({ configFile: false, root: import.meta.dirname + '/..', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'true', __AI_HOSTS__: '[]' }, resolve: { alias: { '#pages': import.meta.dirname + '/../src/pages.offline.ts' } } });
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

ok(c().cuts.flatMap((k) => k.changes).every((x) => S.isKnown(x.call) && (x.undo ?? []).every(S.isKnown)), 'the gate knows every request in these plans, and every undo', c().cuts.flatMap((k) => k.changes).flatMap((x) => [x.call, ...(x.undo ?? [])]).filter((x) => !S.isKnown(x)));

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
ok(ran.every((k) => k.checks.length && k.checks.every((x) => x.ok || (x.ok === null && /left it switched off/.test(x.d)))), 'every cut was checked and held', ran.filter((k) => !k.checks.every((x) => x.ok)).map((k) => [k.t, k.checks]));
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
const n0 = cut('azure', 'contoso-deploy').changes.length; await E.retry(api, cut('azure', 'contoso-deploy').id); ok(!api.w.ras.some((r) => r.properties.principalId === APP) && cut('azure', 'contoso-deploy').state === 'done' && cut('azure', 'contoso-deploy').changes.length === n0 + 1 && cut('azure', 'contoso-deploy').checks.every((k) => k.ok !== false), '“Try again” takes it away, and keeps what was done before for the undo', cut('azure', 'contoso-deploy'));
const keys = () => c().log.filter((e) => e.k === 'change' && /regenerateKey/.test(e.call ?? '')).length, k0 = keys(); await E.retry(api, cut('storage-keys', 'stappprod').id); ok(keys() === k0, 'trying again when nothing came back doesn’t replace the keys a second time', keys() - k0);
api.w.res.find((r) => r.name === 'stappprod').properties.allowSharedKeyAccess = true; await E.patrol(api, null); await E.retry(api, cut('storage-keys', 'stappprod').id); ok(keys() === k0 + 2 && api.w.res.find((r) => r.name === 'stappprod').properties.allowSharedKeyAccess === false, 'but when somebody opened the account again, the keys are replaced again', keys() - k0);
const dana = api.w.users.find((u) => u.userPrincipalName === 'dana.reyes@contoso.com'); dana.accountEnabled = true; const s0 = dana.signInSessionsValidFromDateTime; await new Promise((r) => setTimeout(r, 5)); await E.patrol(api, null); await E.retry(api, cut('user-stop', 'dana.reyes@contoso.com').id); ok(!dana.accountEnabled && dana.signInSessionsValidFromDateTime > s0, 'an account that was switched back on is locked and signed out again');
api.w.ras = api.w.ras.filter((r) => !r.id.endsWith(NEW));

console.log('\nundo');
for (const k of c().cuts.filter((x) => x.state === 'done').reverse()) if (E.undoable(k).length) await E.undo(api, k.id);
const norm = (s) => { const x = JSON.parse(s); const strip = (l, f) => l.map((y) => Object.fromEntries(Object.entries(y).filter(([k]) => !f.includes(k)))).map((y) => JSON.stringify(y, Object.keys(y).sort())).sort(); return { users: strip(x.users, ['signInSessionsValidFromDateTime']), sps: strip(x.sps, ['passwordCredentials']), ras: x.ras.map((r) => r.id + r.properties.principalId + r.properties.roleDefinitionId).sort(), vaults: x.res.filter((r) => /vaults|storage|sites/.test(r.type)).map((r) => [r.name, r.properties.publicNetworkAccess, r.properties.allowSharedKeyAccess, r.properties.networkAcls, (r.properties.accessPolicies ?? []).map((p) => p.objectId + JSON.stringify(p.permissions)).sort(), r.properties.state, r.basic]), ids: x.res.map((r) => [r.name, Object.keys(r.identity?.userAssignedIdentities ?? {})]), dir: x.dir.map((r) => r.principalId + r.roleDefinitionId).sort(), el: x.eligible.length, ar: x.appRoles.map((r) => r.principalId + r.appRoleId).sort(), gr: x.grants.map((g) => g.clientId + g.principalId + g.scope), nics: x.res.filter((r) => /networkInterfaces/.test(r.type)).map((r) => r.properties.networkSecurityGroup?.id) }; };
const A0 = norm(before), A1 = norm(snap()); for (const k of Object.keys(A0)) ok(JSON.stringify(A0[k]) === JSON.stringify(A1[k]), `back as it was: ${k}`, [A0[k], A1[k]]);

ok(H.foundNothing([{ state: 'none', note: 'Only part of the picture: SigninLogs isn’t collected.' }, { state: 'blind', note: 'x' }, { state: 'none' }]) === 'Nothing found here. Only part of the picture: SigninLogs isn’t collected.' && H.foundNothing([{ state: 'none' }]) === 'Nothing found here.', '“nothing found” says when only part of the logs was searched');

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

console.log('\nwhat a plan and a check may claim');
{
  // each on a practice tenant of its own, changed here to look like the awkward case
  const G = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`, DANA = G(232), RGA = `/subscriptions/${G(1)}/resourceGroups/rg-app/providers`, GA = '62e90394-69f5-4237-9190-012177145e10', by = (p) => (r) => r.id.endsWith('/' + p);
  const ent = (kind, ref, name, facts = []) => ({ id: `${kind}:${ref}`, kind, ref, name, facts, verdict: 'confirmed', why: [], added: '' }), act = (id) => A.actionById[id], kase = { emergency: [], entities: [], cuts: [] };
  const cutOf = (plan, s = 'done') => ({ ...plan, results: Object.fromEntries(plan.changes.filter((x) => !x.off).map((x) => [x.id, { s }])), ran: new Date().toISOString() });
  const go = async (api, plan) => { for (const x of plan.changes.filter((x) => !x.off)) await api.send(x.call, x.who); return cutOf(plan); };
  const refuse = (api, re, status = 403, msg = 'no') => { const send = api.send.bind(api); api.send = (k, w) => (re.test(k.u) ? Promise.reject(new P.ApiError(status, 'Refused', msg)) : send(k, w)); return api; };
  const dana = ent('user', DANA, 'dana.reyes@contoso.com'), mi = ent('mi', MI, 'id-app', [['Resource', `${RGA}/Microsoft.ManagedIdentity/userAssignedIdentities/id-app`]]), appE = ent('app', APP, 'contoso-deploy');
  const all = (p) => [p.t, p.feels, p.lands, p.leaves, ...(p.warn ?? [])].join(' '), red = (l) => l.filter((x) => x.ok === false).length;

  { // administrator role and vault access through a group
    const a = new DemoApi(0); a.w.groups.push({ '@odata.type': '#microsoft.graph.group', id: G(4002), displayName: 'tier-0', members: [DANA] }); a.w.dir.push({ id: 'dr-g', principalId: G(4002), roleDefinitionId: GA, directoryScopeId: '/' });
    const p = await act('directory').plan(a, dana, kase), g = p.changes.find((x) => /tier-0/.test(x.t)); ok(g?.off && /Global Administrator/.test(g.t) && /stays an administrator/.test(all(p)), 'an administrator role held through a group is shown, switched off', p);
    const l = await act('directory').check(a, dana, await go(a, p)); ok(!red(l) && l.some((x) => x.ok === null && /left it switched off: Global Administrator through tier-0/.test(x.d ?? '')), 'and the check says it is still open, because the line was left off', l); a.w.groups.push({ ...a.w.groups.at(-1), id: G(4003), displayName: 'late' }); a.w.dir.push({ id: 'dr-l', principalId: G(4003), roleDefinitionId: GA, directoryScopeId: '/' }); ok((await act('directory').check(a, dana, cutOf(p))).some((x) => x.ok === false && /through late/.test(x.d) && /tier-0/.test(x.d)), 'a group role that wasn’t in the plan does keep it red'); a.w.groups.pop(); a.w.dir.pop();
    a.w.dir = a.w.dir.filter((x) => x.id !== 'dr-g'); a.w.eligible.push({ id: 'el-9', principalId: DANA, roleDefinitionId: GA, directoryScopeId: '/' }); ok(red(await act('directory').check(a, dana, cutOf(p))) === 1, 'a role that can still be switched on is noticed');
    let kql = ''; const pol = { tenantId: 't', objectId: G(4002), permissions: { secrets: ['get'] } }; a.rg = async (k) => { kql = k; return k.includes(G(4002)) ? [{ id: `${RGA}/Microsoft.KeyVault/vaults/kv-app-prod`, name: 'kv-app-prod', policy: pol }] : []; };
    const v = await act('vaults').plan(a, dana, kase), vl = await act('vaults').check(a, dana, cutOf(v)); ok(v.changes.length === 1 && v.changes[0].off && /tier-0/.test(v.changes[0].t) && !red(vl) && vl.some((x) => x.ok === null && /left it switched off: kv-app-prod through tier-0/.test(x.d)), 'a vault that a group opens is shown, and the check says it is still open', [v, vl]); ok(red(await act('vaults').check(a, dana, { ...cutOf(v), changes: [] })) === 1, 'one that wasn’t in the plan keeps it red');
    ok(/limit 2000/.test(kql), 'a vault with more than 128 entries is read to the end', kql); await A.vaultPolicies({ rg: async (k) => { kql = k; return []; } }); ok(/limit 2000/.test(kql), 'also for K5'); ok(/\| order by id asc, tostring\(policy\.objectId\) asc$/.test(kql), 'and in an order that puts no two rows in one place', kql);
  }
  { // the same for Azure roles, and a group that holds the responder too
    const a = new DemoApi(0), OWN = `/subscriptions/${G(1)}`, ra = (n, who) => ({ id: `${OWN}/providers/Microsoft.Authorization/roleAssignments/${G(n)}`, properties: { roleDefinitionId: '/x/8e3af657-a8ff-443c-a75c-2fe8c4bcb635', principalId: who, principalType: 'Group', scope: OWN } }), em = { ...kase, emergency: [{ id: G(1001), name: 'Emergency 1' }] };
    a.w.groups.push({ '@odata.type': '#microsoft.graph.group', id: G(4002), displayName: 'tier-0', members: [DANA, DEMO_ME.id] }, { '@odata.type': '#microsoft.graph.group', id: G(4003), displayName: 'ops', members: [DANA, G(1001)] }); a.w.ras.push(ra(9001, G(4002)), ra(9002, G(4003))); a.w.dir.push({ id: 'dr-g', principalId: G(4002), roleDefinitionId: GA, directoryScopeId: '/' });
    const p = await act('azure').plan(a, dana, em), l = await act('azure').check(a, dana, await go(a, p)); ok(!red(l) && l.some((x) => x.ok === null && /left it switched off: Owner on .* through tier-0/.test(x.d)), 'an Azure role that a group still gives is named as open', l); a.w.ras.push(ra(9003, G(4003))); ok(red(await act('azure').check(a, dana, cutOf(p))) === 1, 'and a new one through a group is noticed'); a.w.ras.pop();
    const both = cutOf({ ...p, changes: p.changes.map((x) => ({ ...x, off: false })) }); for (const x of both.changes) await a.send(x.call); ok((await act('azure').check(a, dana, both)).every((x) => x.ok), 'with the lines switched on, everything is green');
    ok(p.warn.some((x) => /^You are in the group tier-0/.test(x)) && p.warn.some((x) => /^Emergency 1 is in the group ops/.test(x)), 'a group that holds you or an emergency account is pointed out', p.warn); ok(/You are in the group tier-0/.test(all(await act('directory').plan(a, dana, em))), 'also for administrator roles');
    a.w.groups.pop(); a.w.groups.at(-1).members = [DANA]; ok(!/may not be able to undo/.test(all(await act('directory').plan(a, dana, em))), 'and nobody is warned about a group they aren’t in');
    a.w.groups.at(-1).members = [DANA, DEMO_ME.id]; const rg = a.rg.bind(a); a.rg = async (k) => (/policy\.objectId\) in~/.test(k) ? [{ id: `${RGA}/Microsoft.KeyVault/vaults/kv-app-prod`, name: 'kv-app-prod', policy: { tenantId: 't', objectId: G(4002), permissions: { secrets: ['get'] } } }] : rg(k)); ok(/You are in the group tier-0/.test(all(await act('vaults').plan(a, dana, em))), 'also for vaults'); a.rg = rg;
    a.w.groups[0].members.push(DEMO_ME.id); ok(/You are in the group app-storage-writers/.test(all(await A.switchById.k5.plan(a, em))), 'also in K5');
    const blind = refuse(a, new RegExp(`${DEMO_ME.id}/getMemberGroups`)); ok(/couldn’t check whether/i.test(all(await act('directory').plan(blind, dana, em))), 'a group list that couldn’t be read is said');
    const b = new DemoApi(0), mg = { id: `/providers/Microsoft.Management/managementGroups/mg/providers/Microsoft.Authorization/roleAssignments/${G(6998)}`, principalId: DANA, scope: '/providers/Microsoft.Management/managementGroups/mg', role: '/x/8e3af657-a8ff-443c-a75c-2fe8c4bcb635', properties: {} }; b.rg = async (k) => (k.includes(DANA) ? [mg, { ...mg, id: mg.id.toUpperCase() }, mg] : []); const once = await act('azure').plan(b, dana, kase); ok(once.changes.length === 1 && /One of these roles sits above/.test(all(once)), 'a role above the subscriptions that comes back three times is counted once', once.warn);
  }
  { // roles that can be switched on, with an end date, or not readable
    const a = new DemoApi(0), end = '2027-04-10T00:00:00Z'; a.w.eligible[0].endDateTime = end; const p = await act('directory').plan(a, dana, kase), x = p.changes.find((y) => y.id.startsWith('e-')).undo[0].b.scheduleInfo.expiration;
    ok(x.type === 'afterDateTime' && x.endDateTime === end, 'undo gives a role that can be switched on its old end date', x);
    const r = refuse(new DemoApi(0), /roleEligibilityScheduleInstances|getMemberGroups/), q1 = await act('directory').plan(r, dana, kase); ok(/PIM\) couldn’t be read/.test(all(q1)) && /Its groups.*couldn’t be read/.test(all(q1)), 'a refused read is said, not hidden', q1.warn);
    ok((await act('directory').check(r, dana, cutOf(q1))).filter((y) => y.ok === null).length === 2, 'and the check says it can’t tell');
    ok(!/couldn’t be read/.test(all(await act('directory').plan(refuse(new DemoApi(0), /roleEligibilityScheduleInstances/, 400, 'The tenant needs a Microsoft Entra ID P2 license'), dana, kase))), 'a tenant without PIM hears nothing about it');
    ok(/PIM/.test((await act('azure').plan(a, dana, kase)).leaves) && !/PIM/.test((await act('azure').plan(a, mi, kase)).leaves), 'Azure roles that a person can switch on are named as left');
  }
  { // how long it takes
    const a = new DemoApi(0); a.w.ras.push({ id: `/providers/Microsoft.Management/managementGroups/mg/providers/Microsoft.Authorization/roleAssignments/${G(6999)}`, properties: { roleDefinitionId: '/x/ba92f5b4-2d11-453d-a403-e96b0029c9fe', principalId: MI, principalType: 'ServicePrincipal', scope: '/providers/Microsoft.Management/managementGroups/mg' } });
    const k5 = await A.switchById.k5.plan(a, kase); ok(/several hours/.test((await act('azure').plan(a, mi, kase)).lands) && /several hours/.test(k5.lands) && /24 hours/.test(k5.lands) && /Exchange/.test(k5.leaves), 'data roles on a management group, and what sits inside a token, take longer', k5.lands);
    ok(/24 hours/.test((await act('app-grants').plan(a, mi, kase)).lands) && !/24 hours/.test((await act('app-grants').plan(a, appE, kase)).lands) && /24 hours/.test((await act('directory').plan(a, mi, kase)).leaves), 'a machine token lives for a day, an app’s token for an hour');
  }
  { // the responder is never cut, wherever the name sits in a request
    const a = new DemoApi(0); a.w.grants.push({ id: 'og-me', clientId: APP, consentType: 'Principal', principalId: DEMO_ME.id, resourceId: G(500), scope: 'User.Read' }); const p = await act('user-grants').plan(a, ent('user', DEMO_ME.id, 'you'), kase); S.arm();
    ok(p.changes.length === 1 && S.withoutProtected(p.changes).changes.length === 0, 'app approvals of a protected account are left alone'); ok(/approved for everyone/.test(p.leaves), 'and apps approved for everyone are named as left');
    const no = (t, plane, m, u, b, re) => { let e; try { S.guard({ plane, m, u, b }); } catch (x) { e = x; } ok(e?.name === 'Blocked' && re.test(e.message), `the gate refuses ${t}`, e?.message); }, KV = `${RGA}/Microsoft.KeyVault/vaults/v`, prot = /protected/, shape = /isn’t a change/;
    no('taking a protected account off a vault', 'arm', 'PUT', `${KV}/accessPolicies/remove?api-version=x`, { properties: { accessPolicies: [{ objectId: DEMO_ME.id.toUpperCase() }] } }, prot);
    no('taking a protected account’s eligible role', 'graph', 'POST', '/v1.0/roleManagement/directory/roleEligibilityScheduleRequests', { action: 'adminRemove', principalId: DEMO_ME.id }, prot);
    no('a sign-in policy of another shape', 'graph', 'POST', '/v1.0/identity/conditionalAccess/policies', { displayName: 'IR-01 x', state: 'enabled', conditions: { users: { includeUsers: [DEMO_ME.id] } }, grantControls: { builtInControls: ['block'] } }, shape);
    no('switching a policy on', 'graph', 'PATCH', `/v1.0/identity/conditionalAccess/policies/${G(1)}`, { state: 'enabled' }, shape);
    no('another property of a vault', 'arm', 'PATCH', KV, { properties: { enablePurgeProtection: false } }, shape); no('activating a role', 'graph', 'POST', '/v1.0/roleManagement/directory/roleEligibilityScheduleRequests', { action: 'selfActivate' }, shape);
    // the whole body is searched, wherever the name sits in it. Requests that give something back are let through, or an undo would fail
    S.protect([{ id: DEMO_ME.id, name: 'You are protected' }, { id: G(1001), name: 'Emergency 1' }, { id: DEMO_ME.appId, name: 'This console', app: true }]);
    const CAP = '/v1.0/identity/conditionalAccess/policies', rule = (users, more = {}) => ({ displayName: 'IR-01 x', state: 'enabled', conditions: { users: { includeUsers: ['All'], ...users }, ...more }, grantControls: { builtInControls: ['block'] } }), ALL = [DEMO_ME.id, G(1001).toUpperCase()], ELIG = '/v1.0/roleManagement/directory/roleEligibilityScheduleRequests';
    const yes = (t, plane, m, u, b) => { let e; try { S.guard({ plane, m, u, b }); } catch (x) { e = x; } ok(!e, `the gate lets through ${t}`, e?.message); };
    yes('a block that leaves out everyone protected', 'graph', 'POST', CAP, rule({ excludeUsers: ALL }));
    no('a block that leaves out only some of them', 'graph', 'POST', CAP, rule({ excludeUsers: [DEMO_ME.id] }), /Emergency 1 isn’t left out/);
    no('a block on the console itself', 'graph', 'POST', CAP, rule({ excludeUsers: ALL }, { clientApplications: { includeServicePrincipals: [DEMO_ME.appId] } }), /This console is protected/);
    no('a protected name in the settings for ordinary users', 'graph', 'PATCH', '/v1.0/policies/authorizationPolicy', { defaultUserRolePermissions: { x: [`a/${DEMO_ME.id}`] } }, prot);
    no('a protected name in a list with others', 'arm', 'PUT', `${KV}/accessPolicies/remove?api-version=x`, { properties: { accessPolicies: [{ objectId: MI }, { objectId: G(1001) }] } }, prot);
    yes('switching the block off again', 'graph', 'PATCH', `${CAP}/${G(1)}`, { state: 'disabled' });
    const RAS = `/subscriptions/${G(1)}/providers/Microsoft.Authorization/roleAssignments/${G(2)}`;
    for (const [t, ...k] of [['an Azure role', 'arm', 'PUT', `${RAS}?api-version=x`, { properties: { principalId: DEMO_ME.id } }], ['an administrator role', 'graph', 'POST', '/v1.0/roleManagement/directory/roleAssignments', { principalId: DEMO_ME.id }], ['a role to switch on', 'graph', 'POST', ELIG, { action: 'adminAssign', principalId: DEMO_ME.id }], ['a place on a vault’s list', 'arm', 'PUT', `${KV}/accessPolicies/add?api-version=x`, { properties: { accessPolicies: [{ objectId: DEMO_ME.id }] } }], ['an app approval', 'graph', 'POST', '/v1.0/oauth2PermissionGrants', { clientId: APP, principalId: DEMO_ME.id }], ['the old rule for other tenants', 'graph', 'PATCH', '/v1.0/policies/crossTenantAccessPolicy/default', { b2bCollaborationOutbound: { usersAndGroups: { accessType: 'blocked', targets: [{ target: DEMO_ME.id }] } } }]]) yes(`giving a protected account back ${t}`, ...k);
    yes('switching a protected person back on', 'graph', 'PATCH', `/v1.0/users/${G(1001)}`, { accountEnabled: true }); yes('switching the console’s own app back on', 'graph', 'PATCH', `/v1.0/servicePrincipals/${DEMO_ME.appId}`, { accountEnabled: true }); yes('giving the console a permission back', 'graph', 'POST', `/v1.0/servicePrincipals/${DEMO_ME.appId}/appRoleAssignments`, { principalId: DEMO_ME.appId, resourceId: APP, appRoleId: APP });
    no('switching a protected person off', 'graph', 'PATCH', `/v1.0/users/${G(1001)}`, { accountEnabled: false }, prot); no('a value that only looks like switching on', 'graph', 'PATCH', `/v1.0/users/${G(1001)}`, { accountEnabled: 'true' }, prot); no('taking a permission of the console away', 'graph', 'DELETE', `/v1.0/servicePrincipals/${DEMO_ME.appId}/appRoleAssignments/x`, undefined, prot); no('signing a protected person out', 'graph', 'POST', `/v1.0/users/${G(1001)}/revokeSignInSessions`, undefined, prot);
    { // what is checked has to be what the browser sends, and what Microsoft makes of it
      const U = G(5), VM = `${RGA}/Microsoft.Compute/virtualMachines/vm`, Q = '?api-version=2024-07-01', out = { id: '0', method: 'POST', url: `/users/${U}/revokeSignInSessions`, headers: { 'Content-Type': 'application/json' }, body: {} }, kill = { id: '1', method: 'DELETE', url: `/users/${U}` };
      for (const d of ['..', '.', '%2e%2e', '%2E%2E', '.%2e', '%2e.', '.\t.', '.\n.', '...', '%20', '..%20', '%252e%252e', '%2e%2e%2f..', '..%5c..', '%c0%ae%c0%ae', '%00', 'x%3f', 'x%23', '..\\..']) {
        const n = JSON.stringify(d);
        no(`${n} where a run command’s name belongs`, 'arm', 'DELETE', `${VM}/runCommands/${d}${Q}`, undefined, shape); no(`${n} under an app’s permissions`, 'graph', 'DELETE', `/v1.0/servicePrincipals/${U}/appRoleAssignments/${d}`, undefined, shape);
        no(`${n} under an app’s trusts`, 'graph', 'DELETE', `/v1.0/applications/${U}/federatedIdentityCredentials/${d}`, undefined, shape); no(`${n} under an identity’s trusts`, 'arm', 'DELETE', `${RGA}/Microsoft.ManagedIdentity/userAssignedIdentities/i/federatedIdentityCredentials/${d}${Q}`, undefined, shape); no(`${n} where a machine’s name belongs`, 'arm', 'POST', `${RGA}/Microsoft.Compute/virtualMachines/${d}/start${Q}`, undefined, shape);
      }
      no('an address that is cut off at a #', 'arm', 'DELETE', `/subscriptions/${G(1)}/resourceGroups/rg#/providers/Microsoft.Authorization/roleAssignments/${U}${Q}`, undefined, shape); no('a # behind the question mark', 'arm', 'DELETE', `${VM}/runCommands/x?#`, undefined, shape); no('a tab at the end', 'arm', 'DELETE', `${VM}/runCommands/x\t`, undefined, shape);
      no('a second question mark', 'arm', 'DELETE', `${VM}/runCommands/x${Q}?x=1`, undefined, shape); no('one more setting in the address', 'arm', 'DELETE', `${VM}/runCommands/x${Q}&forceDeletion=true`, undefined, shape); no('a setting on a Graph change', 'graph', 'DELETE', `/v1.0/oauth2PermissionGrants/x?$x=1`, undefined, shape);
      for (const [t, u, b] of [['with a query', '/v1.0/$batch?x=1', { requests: [kill] }], ['with an empty query', '/v1.0/$batch?', { requests: [kill] }], ['in capitals', '/v1.0/$BATCH', { requests: [kill] }], ['with an encoded sign', '/v1.0/%24batch', { requests: [kill] }], ['with the list under another key', '/v1.0/$batch', { Requests: [kill] }], ['with a second list', '/v1.0/$batch', { requests: [out], Requests: [kill] }], ['without a list', '/v1.0/$batch', {}], ['without a body', '/v1.0/$batch', undefined], ['with an empty list', '/v1.0/$batch', { requests: [] }], ['with something that isn’t a list', '/v1.0/$batch', { requests: { every: 1 } }], ['with nothing in the list', '/v1.0/$batch', { requests: [null] }],
        ['with one bad request among good ones', '/v1.0/$batch', { requests: [out, kill] }], ['with a batch inside', '/v1.0/$batch', { requests: [{ ...out, url: '/$batch', body: { requests: [kill] } }] }], ['with the method written twice', '/v1.0/$batch', { requests: [{ ...out, Method: 'DELETE', URL: kill.url }] }], ['with a header that changes the method', '/v1.0/$batch', { requests: [{ ...out, headers: { 'X-HTTP-Method-Override': 'DELETE' } }] }], ['with contents in a sign-out', '/v1.0/$batch', { requests: [{ ...out, body: { x: 1 } }] }], ['with a longer address', '/v1.0/$batch', { requests: [{ ...out, url: `${out.url}?x` }] }], ['with a line break after the address', '/v1.0/$batch', { requests: [{ ...out, url: `${out.url}\n` }] }]]) no(`a batch ${t}`, 'graph', 'POST', u, b, shape);
      yes('a batch of sign-outs', 'graph', 'POST', '/v1.0/$batch', { requests: [out] }); no('a batch that signs a protected person out', 'graph', 'POST', '/v1.0/$batch', { requests: [out, { ...out, url: `/users/${G(1001).toUpperCase()}/revokeSignInSessions` }] }, prot);
      no('signing a protected person out with contents that look like switching on', 'graph', 'POST', `/v1.0/users/${G(1001)}/revokeSignInSessions`, { accountEnabled: true }, prot); no('a request that says two things about a role', 'graph', 'POST', ELIG, { action: 'adminAssign', Action: 'adminRemove', principalId: DEMO_ME.id }, shape); no('a block with a second list of who is left out', 'graph', 'POST', CAP, rule({ excludeUsers: ALL, ExcludeUsers: [] }), shape);
      const send = (k) => { try { S.guard(k); return false; } catch (e) { return e.name === 'Blocked'; } }; ok(send({ plane: 'graph', m: 'POST', u: `/v1.0/users/${U}/revokeSignInSessions`, h: { 'X-HTTP-Method-Override': 'DELETE' } }), 'the gate refuses a change with a header of its own'); ok(send({ plane: 'graph', m: 'GET', u: '/v1.0/users', h: { Authorization: 'x' } }) && !send({ plane: 'graph', m: 'GET', u: '/v1.0/users', h: { ConsistencyLevel: 'eventual' } }), 'and a read may only say how fresh its answer has to be');
      yes('names with spaces, brackets and letters of other languages', 'arm', 'DELETE', `/subscriptions/${G(1)}/resourceGroups/équipe (web)/providers/Microsoft.Insights/activityLogAlerts/my alert/providers/Microsoft.Authorization/roleAssignments/${U}${Q}`); yes('an encoded letter in a name', 'arm', 'DELETE', `${VM}/runCommands/r%C3%A9${Q}`);
      S.disarm();
      for (const [t, m, u] of [['another host', 'GET', '@evil.example/steal'], ['another host behind a dot', 'GET', '.evil.example/x'], ['another port', 'GET', ':8443/x'], ['a search that climbs into a batch', 'POST', '/v1.0/directoryObjects/..\\$batch?/getMemberGroups'], ['a search that climbs to a person', 'POST', `/v1.0/directoryObjects/..\\users\\${U}\\revokeSignInSessions?/getMemberGroups`], ['a search that ends at a #', 'POST', `/v1.0/directoryObjects/..#/getMemberGroups`], ['a search with encoded dots', 'POST', '/v1.0/directoryObjects/%2e%2e/getMemberGroups']]) ok(send({ plane: 'graph', m, u, b: m === 'POST' ? { requests: [kill] } : undefined }), `while changes are locked, the gate refuses ${t}`);
      ok(![['graph', 'GET', '/v1.0/users?$filter=accountEnabled eq true&$select=id'], ['graph', 'POST', `/v1.0/directoryObjects/${U}/getMemberGroups`], ['graph', 'POST', '/v1.0/directoryObjects/getByIds'], ['graph', 'POST', '/v1.0/security/runHuntingQuery'], ['arm', 'POST', '/providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01']].some(([plane, m, u]) => send({ plane, m, u })), 'and still lets every kind of read through');
      S.arm();
    }
    { // through the whole console: a file from elsewhere, an undo, and what leaves the browser
      const was = c(), DANA_ = 'user:' + DANA; C.setCase({ ...C.newCase(DEMO_ME, true), entities: [dana] }); const t = new DemoApi(0); await E.makePlans(t); await E.runCuts(t, ['user-stop:' + DANA_]); S.protect([{ id: DANA, name: 'The emergency account dana' }]); await E.undo(t, 'user-stop:' + DANA_); ok(t.w.users.find((x) => x.id === DANA).accountEnabled && c().cuts.find((k) => k.id === 'user-stop:' + DANA_).state === 'undone', 'an account that was named as an emergency account after its cut can be switched on again', c().cuts.find((k) => k.id === 'user-stop:' + DANA_).results);
      const { openFile, caseFile } = await v.ssrLoadModule('/src/console/share.ts'), bad = (id, u, call = { plane: 'graph', m: 'PATCH', u: `/v1.0/servicePrincipals/${APP}`, b: { accountEnabled: false } }) => ({ id, t: id, call, undo: [u] }); C.setCase(C.newCase(DEMO_ME, true)); const f = JSON.parse(caseFile(c()));
      const base = { target: 'tenant', t: 'x', feels: '', lands: '', ran: '2030-01-01T00:00:00Z', on: true, state: 'done', planned: '', checks: [] };
      f.cuts = [{ ...base, id: 'app-stop:x', action: 'app-stop', results: { a: { s: 'done' }, b: { s: 'done' } }, changes: [bad('a', { plane: 'graph', m: 'POST', u: '/v1.0/$batch?x=1', b: { requests: [{ id: '1', method: 'DELETE', url: `/users/${G(5)}` }] } }), bad('b', { plane: 'arm', m: 'DELETE', u: `${RGA}/Microsoft.Compute/virtualMachines/vm/runCommands/%2e%2e?api-version=2024-07-01` })] },
        { ...base, id: 'switch:nodelete', action: 'switch:nodelete', results: { a: { s: 'done' } }, changes: [bad('a', undefined, { plane: 'arm', m: 'PUT', u: '@evil.example/steal' })].map(({ undo, ...x }) => x) }];
      openFile(JSON.stringify(f), 'x.json'); ok(c().cuts.find((k) => k.id === 'app-stop:x').changes.every((x) => !x.undo), 'a file can’t bring an undo that hides something else');
      const sent = [], real = globalThis.fetch; globalThis.fetch = async (u, o) => { sent.push(`${o.method} ${u}`); return new Response('{}', { status: 200 }); }; const live = new P.LiveApi(DEMO_ME, 'contain', async () => 'tok'); await E.undo(live, 'app-stop:x'); await E.patrol(live, null); globalThis.fetch = real; ok(!sent.length, 'and nothing from such a file leaves the browser', sent);
      C.setCase(was); S.protect([{ id: DEMO_ME.id, name: 'You are protected' }, { id: G(1001), name: 'Emergency 1' }, { id: DEMO_ME.appId, name: 'This console', app: true }]);
    }
    yes('a network card whose tag names a protected account', 'arm', 'PUT', `${RGA}/Microsoft.Network/networkInterfaces/n?api-version=x`, { tags: { owner: DEMO_ME.id }, properties: {} });
    // an emergency account that is named after the block was planned
    const t = new DemoApi(0), was = c(), pro = (l) => S.protect([{ id: DEMO_ME.id, name: 'You' }, ...l]); C.setCase({ ...C.newCase(DEMO_ME, true), emergency: [{ id: G(1001), name: 'Emergency 1' }] }); pro(c().emergency); const kid = await E.planSwitch(t, 'k1'), late = [...c().emergency, { id: G(1002), name: 'Emergency 2' }]; C.edit(() => ({ emergency: late })); pro(late);
    await E.runCuts(t, [kid]); ok(!t.w.ca.length && /Emergency 2 isn’t left out/.test(c().cuts[0].results.block.e), 'a block that was planned before an emergency account was named isn’t sent', c().cuts[0].results); await E.retry(t, kid); ok(c().cuts[0].state === 'done' && t.w.ca.length === 1 && t.w.ca[0].conditions.users.excludeUsers.includes(G(1002)), '“Try again” plans it anew and leaves that account out', [c().cuts[0].results, t.w.ca]);
    C.setCase(was); S.protect([{ id: DEMO_ME.id, name: 'You' }, { id: G(1001), name: 'Emergency 1' }, { id: G(1002), name: 'Emergency 2' }]);
  }
  { // apps
    const a = new DemoApi(0); a.w.sps.find((x) => x.id === APP).keyCredentials = [{ keyId: G(720), displayName: 'CN=sso', usage: 'Sign' }]; const ap = a.w.apps[0]; ap.servicePrincipalLockConfiguration = { isEnabled: true }; ap.fics.push({ id: G(713), name: 'flex', issuer: 'https://token.actions.githubusercontent.com', audiences: ['x'] });
    const p = await act('app-creds').plan(a, appE, kase), f = p.changes.find((x) => x.id === G(713)); ok(/SAML/.test(all(p)) && p.changes.some((x) => /signing certificate/.test(x.was)) && /property lock is on/.test(all(p)), 'a SAML signing certificate and the property lock are pointed out', p.warn);
    ok(!f.undo && !/undefined/.test(f.t) && p.changes.find((x) => x.id === G(711)).undo, 'a trust without a subject offers no undo', f);
  }
  { // machines
    const a = new DemoApi(0), vm = a.w.res.find(by('vm-web02')), twin = structuredClone(vm); twin.id = twin.id.replace('rg-app', 'rg-two'); a.w.res.push(twin); const vmss = a.w.res.find(by('vmss-build')); vmss.identity = structuredClone(vm.identity);
    const p = await act('mi-detach').plan(a, mi, kase); ok(new Set(p.changes.map((x) => x.id)).size === p.changes.length && p.changes.filter((x) => /vm-web02/.test(x.t)).length === 2, 'two machines with one name are two changes', p.changes.map((x) => x.id)); ok(/az vmss update-instances/.test(all(p)) && /image or added an extension/.test(all(p)) && /restart/.test(all(p)), 'a scale set comes with the step its running machines need, and with what that step can spread', p.warn);
    const l = await act('mi-detach').check(a, mi, await go(a, p)); ok(!red(l) && l.some((x) => /already running aren’t checked/.test(x.t)), 'and its check says what it didn’t look at', l); a.w.res.push({ ...structuredClone(twin), id: twin.id.replace('rg-two', 'rg-three'), identity: { type: 'UserAssigned', userAssignedIdentities: { [mi.facts[0][1]]: { principalId: MI } } } }); ok(red(await act('mi-detach').check(a, mi, cutOf(p))) === 1, 'a new machine with an old name is noticed');
    const w1 = ent('vm', a.w.res.find(by('vm-web01')).id, 'vm-web01'), long = `line one\n${'x'.repeat(300)}\nlast line`; a.w.res.find(by('vm-web01')).runs = [{ name: 'r', script: long }]; const s1 = await act('vm-scripts').plan(a, w1, kase); ok(s1.changes[0].saved?.source.script === long && s1.changes[0].was.length <= 141, 'the whole script is kept in the case, and a short form is shown', s1.changes[0]);
    const send = a.send.bind(a); a.send = async (k, w) => (/runCommands/.test(k.u) ? { body: { value: [{ id: 'x', name: 'r', properties: { source: { scriptUri: 'https://s.blob.core.windows.net/c/a.ps1?sv=1&sig=SECRET&se=2' }, outputBlobUri: 'https://s/o?sig=SECRET' } }] } } : send(k, w)); const s2 = await act('vm-scripts').plan(a, w1, kase); ok(!JSON.stringify(s2).includes('SECRET') && /a\.ps1/.test(s2.changes[0].was), 'a script behind a link keeps its address and loses its signature', s2.changes[0]);
    ok(/isn’t static/.test(all(await act('vm-stop').plan(a, w1, kase))), 'a public address may change after a stop');
  }
  { // vaults and storage
    const a = new DemoApi(0), kv = a.w.res.find(by('kv-hr-prod')), ve = ent('vault', kv.id, kv.name), vc = await go(a, await act('vault-close').plan(a, ve, kase)); ok(!red(await act('vault-close').check(a, ve, vc)), 'a closed vault checks out'); kv.properties.networkAcls.bypass = 'AzureServices'; ok(red(await act('vault-close').check(a, ve, vc)) === 1, 'trusted services that come back are noticed');
    const st = a.w.res.find(by('stappprod')), se = ent('storage', st.id, st.name), rule = { tenantId: 't', resourceId: '/x/y' }; st.properties.publicNetworkAccess = 'Disabled'; st.properties.networkAcls.resourceAccessRules = [rule]; const sp = await act('storage-close').plan(a, se, kase); ok(sp.changes.length === 1 && /1 single Azure resource /.test(sp.changes[0].was), 'a closed account that still lets something in gets a plan', sp.changes);
    ok(red(await act('storage-close').check(a, se, cutOf(sp))) === 2, 'and isn’t called closed before the cut'); ok(!red(await act('storage-close').check(a, se, await go(a, sp))) && !(await act('storage-close').plan(a, se, kase)).changes.length, 'but after it'); await a.send(sp.changes[0].undo[0]); ok(st.properties.networkAcls.resourceAccessRules[0].resourceId === '/x/y', 'undo brings the single resource back');
    ok(!/never said/.test(all(sp)), 'a known setting needs no warning'); st.properties.publicNetworkAccess = 'Enabled'; delete st.properties.allowBlobPublicAccess; const un = await act('storage-close').plan(a, se, kase); ok(un.changes[0].undo[0].b.properties.allowBlobPublicAccess === false && /never said whether anonymous access is allowed/.test(all(un)), 'a setting that was never made is called out, because undo leaves it off', un.warn); st.properties.allowBlobPublicAccess = true;
    const kc = await go(a, await act('storage-keys').plan(a, se, kase)), kl = await act('storage-keys').check(a, se, kc); ok(kl.length === 3 && kl.every((x) => x.ok), 'practice shows that both keys are new', kl); st.properties.keyCreationTime = { key1: '2020-01-01T00:00:00Z', key2: new Date().toISOString() }; ok(red(await act('storage-keys').check(a, se, kc)) === 1, 'a key that wasn’t replaced is noticed', await act('storage-keys').check(a, se, kc));
  }
  { // web app slots
    const a = new DemoApi(0), app = a.w.res.find(by('app-portal')), e = ent('webapp', app.id, app.name), k = await go(a, await act('web-stop').plan(a, e, kase)), l = await act('web-stop').check(a, e, k); ok(l.length === 6 && l.every((x) => x.ok), 'every slot and FTP are checked', l); app.slots[0].basic.ftp = true; ok(red(await act('web-stop').check(a, e, k)) === 1, 'FTP that is open again on a slot is noticed'); ok(/Kudu can keep running/.test((await act('web-stop').plan(a, e, kase)).leaves), 'Kudu is named as left');
  }
  { // switches and guests
    const a = new DemoApi(0), sw = A.switchById, small = 'managePermissionGrantsForSelf.microsoft-user-default-low'; a.w.authz.defaultUserRolePermissions.permissionGrantPoliciesAssigned = [small]; const k4 = await sw.k4.plan(a, kase); ok(!k4.changes[0].call.b.defaultUserRolePermissions.permissionGrantPoliciesAssigned.length && /approve apps/.test(k4.changes[0].was), 'K4 stops approvals however the policy is spelled', k4.changes[0]);
    const send = a.send.bind(a); a.send = (k, w) => (/identitySecurityDefaults/.test(k.u) ? Promise.resolve({ body: { isEnabled: true } }) : send(k, w)); const k1 = await sw.k1.plan(a, kase); ok(/Security defaults are on/.test(all(k1)) && /P1/.test(all(k1)), 'K1 says what it needs'); ok(/Guests/.test((await sw.k2.plan(a, kase)).leaves), 'K2 says that guests stay signed in');
    ok(/Guests in: allowed/.test((await sw.k9.plan(a, kase)).changes[0].was), 'K9 shows the setting as it is'); const me = a.w.users.find((u) => u.id === DEMO_ME.id); me.userPrincipalName = 'you_fabrikam.com#EXT#@contoso.onmicrosoft.com'; ok(await sw.k9.plan(a, kase).then(() => false, (e) => /is a guest here/.test(e.message)), 'K9 doesn’t let a guest shut themselves out');
    const lock = await sw.nodelete.plan(a, kase); ok(/User Access Administrator can take the lock off/.test(lock.leaves) && /backups/.test(all(lock)), 'the delete lock says who can take it off');
    const gu = a.w.users.find((u) => u.id === DANA); gu.userPrincipalName = 'dana_x.com#EXT#@contoso.onmicrosoft.com'; const p = await act('user-stop').plan(a, dana, kase), l = await act('user-stop').check(a, dana, await go(a, p)); ok(p.changes.length === 1 && l.length === 1 && l[0].ok && /home tenant/.test(all(p)), 'a guest is disabled, and nobody claims to have ended their sessions', [p, l]);
  }
}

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
{ // cases from before hosts and network cards had full IDs
  const t = new DemoApi(0), of = (x) => t.w.res.find((r) => r.name === x), rid = of('id-app').id, dep = { id: 'mi:' + MI, kind: 'mi', ref: MI, name: 'id-app', facts: [['Resource', rid]], verdict: 'confirmed', why: [], added: '' }, vm = { ...dep, id: 'vm:x', kind: 'vm', ref: of('vm-web01').id, name: 'vm-web01', facts: [] };
  C.setCase({ ...C.newCase(DEMO_ME, true), entities: [dep, vm] }); await E.makePlans(t); const ids = ['mi-detach:' + dep.id, 'vm-fence:vm:x']; await E.runCuts(t, ids);
  const old = JSON.parse(caseFile(c())), name = (id) => id.split('/').pop(); old.cuts = old.cuts.filter((k) => ids.includes(k.id)).map((k) => ({ ...k, changes: k.changes.map((x) => ({ ...x, id: name(x.id) })), results: Object.fromEntries(Object.entries(k.results).map(([i, r]) => [name(i), r])) }));
  C.setCase({ ...C.newCase(DEMO_ME, true), entities: [dep, vm] }); openFile(JSON.stringify(old), 'old.json');
  of('vm-web01').identity = { type: 'UserAssigned', userAssignedIdentities: { [rid]: { principalId: MI } } }; of('vm-web01-nic').properties.networkSecurityGroup = { id: '/x/nsg-web' };
  for (const id of ids) { const k = () => c().cuts.find((x) => x.id === id), n = k().changes.length; await E.patrol(t, null); await E.retry(t, id); ok(k().changes.length === n && k().state === 'done' && !k().changes.some((x) => /added after the cut/.test(x.was)) && k().changes.filter((x) => x.id.startsWith('/')).every((x) => x.undo.length && k().results[x.id].s === 'done'), `“Try again” in an older case knows its own changes, and keeps their undo: ${k().action}`, [n, k().changes.map((x) => [x.id, x.was, x.undo?.length]), k().results]); }
  C.setCase(mine);
}
ok(R.timelineCsv({ ...mine, log: [{ id: '1', at: '2026-01-01T00:00:00Z', k: 'note', t: '=HYPERLINK("http://x")', who: '+1' }] }).includes(`"'=HYPERLINK(`), 'a cell that starts like a formula is made harmless');
{ // a file from somebody else, or a name that the attacker chose, stays a text
  const kv = '/subscriptions/aaaaaaaa-0000-4000-8000-000000000001/resourceGroups/rg-app/providers/Microsoft.KeyVault/vaults/kv', ent = (kind, ref, o = {}) => ({ id: C.entityId(kind, ref), kind, ref, name: 'n', verdict: 'confirmed', why: ['w'], facts: [], added: mine.opened, ...o });
  const put = (o) => { C.setCase(C.newCase(DEMO_ME, true)); return openFile(JSON.stringify({ ...mine, entities: [], findings: [], cuts: [], log: [], tasks: [], proof: undefined, ...o }), 'x.json'); };
  const good = [ent('user', MI), ent('ip', '198.51.100.24'), ent('vault', kv), ent('mi', APP, { facts: [['Resource', kv.replace('KeyVault/vaults/kv', 'ManagedIdentity/userAssignedIdentities/id')]] })], evil = "x') or true or ('a' in~ ('a";
  ok(/nothing new in it\.$/.test(put({ entities: good })) && c().entities.length === 4, 'names that are what they say come in', c().entities);
  for (const x of [ent('user', evil), ent('mi', MI, { facts: [['Resource', `/subscriptions/${evil}`]] }), ent('vault', `${kv}/../../x`), ent('vault', `${kv}?x=1`), ent('vault', `${kv}'`), ent('ip', '1.2.3.4 or'), { ...ent('user', MI), id: `user:${APP}` }, ent('user', MI, { name: { a: 1 } }), ent('user', MI, { verdict: 'x' }), ent('app', MI, { appId: evil }), ent('constructor', MI), null])
    ok(/1 entry wasn’t in order and was left out\.$/.test(put({ entities: [x] })) && !c().entities.length, `a name in a file that isn’t in order stays out: ${JSON.stringify(x)?.slice(0, 110)}`, c().entities);
  put({ log: [{ id: '1', at: mine.opened, k: 'note', t: { a: 1 }, who: 'x' }, { id: '2', at: mine.opened, k: 'odd', t: 'x', who: 'x' }], findings: [{ hunt: 'mint-ops', src: 'x' }], tasks: [{ id: 1 }], cutAt: "2026') evil", opened: 5 });
  ok(c().log.length === 1 && !c().findings.length && !c().tasks.length && c().cutAt === undefined && typeof c().opened === 'string', 'so do events, results, tasks and times', c());
  const k = { id: 'x', action: 'gone', target: 'x', t: 'T', ran: '2030-01-01T00:00:00Z', changes: [] }; ok(/1 entry/.test(put({ cuts: [k] })) && !c().cuts.length && /damaged/.test(put({ cuts: [{ ...k, action: 'app-stop', t: {} }] })), 'a cut of an unknown kind stays out, and one that can’t be shown makes the file damaged');
  C.setCase(mine);
  const asked = [], spy = { me: DEMO_ME, rg: async (q) => (asked.push(q), []), send: async () => ({ body: { value: [] } }) };
  for (const f of [A.azureRoles, A.vaultAccess]) ok(await f(spy, [MI, evil]).then(() => false, (e) => /isn’t an object ID/.test(e.message)) && !asked.length, 'nothing but an ID gets into a query about rights, and it says so', asked);
  const bad = '![p](https://evil.example/p.png) [x](https://evil.example) <img src=x> a\\|b `c`\r\n# h', md = R.reportMarkdown({ ...mine, name: bad, tenantName: bad, entities: [ent('user', MI, { name: bad, why: [bad] })], log: [{ id: '1', at: mine.opened, k: 'note', t: bad, d: bad, who: bad }] });
  ok(!/(?<!\\)\[|(?<!\\)\]|<|(?<!\\)`|^# h/m.test(md) && md.includes('a\\\\\\|b') && md.split('\n').filter((l) => /evil/.test(l) && l.startsWith('| user')).every((l) => l.replace(/\\./g, '').split('|').length === 6), 'a name can’t put a link, a picture or a column into the report', md.split('\n').filter((l) => /evil/.test(l)));
  const row = (who) => R.timelineCsv({ ...mine, log: [{ id: '1', at: mine.opened, k: 'note', t: 'x', who }] }).split('\r\n').slice(1).join('\r\n'); ok(['\t=1+1', ' =1+1', '\r=1+1', '＝1+1', '@x', '-1'].every((x) => row(x).includes(`,"'${x}"`)) && row('Kim = Lee').includes(',"Kim = Lee"'), 'nor a formula into a spreadsheet, however it is written');
  const { harmless } = await v.ssrLoadModule('/src/state.ts'); ok(harmless('vm” (calc) “x') === 'vm (calc) x' && harmless('a’b‘c‚d‛e„f‟g\u2028h\u202ei\u0085j') === 'abcdefghij' && harmless('vm-web01 (köln)') === 'vm-web01 (köln)', 'curly quotes, which PowerShell takes for real ones, don’t get into a script');
}
const can = await checkReady(api); ok(can.length === 10 && can.every((x) => x.ok), 'the practice account can do everything', can);

console.log('\nwhat failed is never called clean');
{
  const Z = await v.ssrLoadModule('/src/console/session.ts'), W = (name) => ({ id: name, guid: name, name }), err = () => { throw new P.ApiError(403, 'Forbidden', 'no'); }, empty = { cols: [], rows: [] };
  const stub = (o = {}) => ({ kind: 'demo', me: DEMO_ME, mode: 'hunt', send: async () => err(), rg: async () => [], logs: async () => empty, xdr: async () => empty, ...o }), src = (o = {}) => ({ ws: [W('one'), W('two')], use: W('one'), tables: new Set(['AADServicePrincipalSignInLogs', 'AzureActivity']), defender: true, notes: [], ...o });
  const start = (a, x) => { C.setCase(C.newCase(DEMO_ME, true)); Z.setSession({ api: a, src: x, state: 'ready' }); }, lastLog = () => c().log.at(-1);
  // a partial answer
  const short = await H.runHunt(stub({ logs: async () => ({ ...empty, cut: true }) }), C.newCase(DEMO_ME, true), src(), 'sp-new-source', 'sentinel'), part = await H.runHunt(stub({ logs: async () => ({ cols: ['a'], rows: [{ a: 1 }], cut: true }) }), C.newCase(DEMO_ME, true), src(), 'sp-new-source', 'sentinel');
  ok(short.state === 'error' && /cut short/.test(short.note) && part.state === 'hit' && part.table.cut, 'a hunt that was cut short and gave no rows didn’t find nothing', short);
  const lost = await H.runHunt(stub({ xdr: async () => { throw new P.NoAnswer('No answer from x'); } }), C.newCase(DEMO_ME, true), src(), 'sp-new-source', 'defender'); ok(lost.note === 'No answer from x. Run it again.', 'a hunt without an answer isn’t called a change', lost.note);
  ok(H.foundNothing([{ state: 'none', src: 'sentinel' }, { state: 'error', src: 'defender', note: 'Not allowed.' }]) === 'Nothing found here. Defender XDR couldn’t look: Not allowed.', 'the other source’s failure stands next to “nothing found”');
  // comparing hunts
  const old = { ...C.newCase(DEMO_ME, true), from: new Date(Date.now() - 30 * 864e5).toISOString() }, noted = []; for (const [id, h] of Object.entries(H.HUNTS)) if (h.x && /compares your window/.test((await H.runHunt(stub(), old, src(), id, 'defender')).note ?? '')) noted.push(id);
  ok(noted.includes('sp-new-source') && noted.includes('spray') && !noted.includes('one-factor-admin') && !noted.includes('iis-exposed') && noted.every((id) => /Baseline/.test(H.HUNTS[id].x)), 'only hunts with days to compare with say that these are gone', noted);
  const from = '2026-12-19T00:00:00.000Z', reads = (q) => (Date.parse(from) - Date.parse(H.reads(q, from))) / 36e5; ok(reads(H.HUNTS['forged-ticket'].s) === 10 && reads('T | where Id == "2399d300-6fca-4e6a-a686-176d00000000" and a > ago(120d)') === 2880, 'hours before the window are asked for too, and an ID isn’t taken for a number of days');
  // the first sweep
  start(stub(), src({ use: undefined, defender: false })); await Z.sweep(H.QUICK, 'First sweep'); ok(lastLog().t === 'First sweep couldn’t run' && !c().findings.length && !Z.getSession().sweep, 'a sweep without any logs says that it couldn’t run', lastLog());
  start(stub({ logs: async () => err(), xdr: async () => err() }), src()); await Z.sweep(['sp-new-source', 'mint-ops'], 'First sweep'); ok(lastLog().d === '0 of 2 hunts found something. 2 couldn’t look', 'and one in which every request was refused says that too', lastLog().d);
  start(stub(), src()); await Z.sweep(['sp-new-source', 'mint-ops'], 'First sweep'); ok(lastLog().d === '0 of 2 hunts found something', 'a sweep that looked everywhere has nothing to add', lastLog().d);
  start(stub({ logs: async () => (Z.stopSweep(), empty) }), src({ defender: false })); await Z.sweep(H.QUICK, 'First sweep'); ok(/stopped/.test(lastLog().t) && /didn’t run/.test(lastLog().d), 'a sweep that was stopped says what is left', lastLog());
  // another workspace
  start(stub({ logs: async (w, q, h) => (h === 'tables' ? err() : empty) }), src({ notes: ['one: old', 'Defender XDR: off'] })); await Z.pickWorkspace(W('two')); const now = Z.getSession().src;
  ok(now.use.name === 'two' && now.unread && now.notes.length === 2 && now.notes[0] === 'Defender XDR: off' && /^two: the list of its tables couldn’t be read/.test(now.notes[1]), 'a workspace whose tables can’t be listed says so, and notes about the old one go', now.notes);
  ok((await H.runHunt(Z.getSession().api, c(), now, 'sp-new-source', 'sentinel')).state === 'none', 'and its hunts run instead of guessing that nothing is collected');
  // the watch
  const t = new DemoApi(0), e = { id: 'user:x', kind: 'user', ref: t.w.users.find((u) => /dana/.test(u.userPrincipalName)).id, name: 'dana', facts: [], verdict: 'confirmed', why: [], added: '' }; C.setCase({ ...C.newCase(DEMO_ME, true), entities: [e] }); await E.makePlans(t); const id = c().cuts.find((k) => k.action === 'user-stop').id; await E.runCuts(t, [id]);
  await E.patrol(t, null); const seen = E.getGuard().last; ok(seen && !E.getGuard().blind, 'a round that read everything counts as a look'); await new Promise((r) => setTimeout(r, 5));
  await E.patrol(stub({ rg: async () => err(), logs: async () => err(), xdr: async () => err() }), src()); ok(E.getGuard().blind >= 2 && E.getGuard().last === seen && c().log.some((x) => /Couldn’t search the logs/.test(x.t)), 'one that couldn’t read is not, and the timeline has the search that failed', E.getGuard());
  // report and files
  const bad1 = { hunt: 'sp-new-source', src: 'sentinel', state: 'error', n: 0, names: [], at: '2026-12-26T00:00:00Z', note: 'Timed out.' }; ok(new RegExp(`the query failed:\\n\\n- ${H.HUNTS['sp-new-source'].t} \\(Sentinel\\): Timed out\\.`).test(R.reportMarkdown({ ...mine, findings: [bad1] })), 'a hunt that failed is in the report');
  C.setCase({ ...mine, findings: [], cuts: [] }); const cut = { id: 'x', action: 'app-stop', target: 'app:x', t: 'T', feels: '', lands: '', ran: '2030-01-01T00:00:00Z', on: true, state: 'done', planned: '' }, call = (u) => ({ id: u, t: 'x', call: { plane: 'graph', m: 'PATCH', u } });
  const said = openFile(JSON.stringify({ ...mine, log: [], findings: [bad1, { ...bad1, hunt: 'gone-hunt' }, { ...bad1, hunt: 'constructor' }], cuts: [{ ...cut, changes: [call('/v1.0/x'), call('@evil.example/steal')] }] }), 'f.json');
  ok(/Merged/.test(said) && c().findings.map((x) => x.hunt).join() === 'sp-new-source' && c().cuts[0].changes.map((x) => x.id).join() === '/v1.0/x' && c().cuts[0].checks.length === 0 && R.reportMarkdown(c()).includes('Timed out'), 'an unknown hunt, missing results and an address outside Microsoft in a file do no harm', [said, c().cuts]);
  ok(/damaged/.test(openFile(JSON.stringify({ ...mine, cuts: [{ ...cut, changes: null }] }), 'f.json')), 'a damaged file is refused in words');
  // "Held" is only for a cut in which everything was seen to be gone
  const kk = (id, oks, more = {}) => ({ ...cut, id, t: id, state: 'done', results: {}, changes: [], checks: oks.map((k, i) => ({ t: `c${i}`, ok: k })), ...more }), cuts = [kk('all', [true, true]), kk('open', [null, true]), kk('unread', [null]), kk('back', [true, false, null]), kk('fresh', [])], md = R.reportMarkdown({ ...mine, cuts }), row = (id) => new RegExp(`^\\| ${id} \\|.*\\| ([^|]+) \\|$`, 'm').exec(md)?.[1];
  ok(row('all') === 'Held' && row('open') === 'Held, with something left open or unclear' && row('unread') === 'Couldn’t be checked' && row('back') === 'Did not hold' && row('fresh') === 'Not checked', 'the report says which cuts have something left open, and which couldn’t be read back', ['all', 'open', 'unread', 'back', 'fresh'].map(row));
  const up = (l) => /we cut their access: (.*)/.exec(R.statusUpdate({ ...mine, cuts: l }, 'x'))?.[1]; ok(up(cuts.slice(0, 3)) === '1 of 3 cuts are in place and checked. In 2 more, something is still open or couldn’t be checked.' && up([cuts[1]]) === '0 of 1 cuts are in place and checked. In 1 cut, something is still open or couldn’t be checked.' && up(cuts.slice(0, 1)) === '1 of 1 cuts are in place and checked.', 'and the update doesn’t count those as checked', [up(cuts.slice(0, 3)), up(cuts.slice(0, 1))]);
  { // K1 in a colleague's file: its undo holds {id} until the ID that Microsoft gave the policy is put in
    const t2 = new DemoApi(0); C.setCase(C.newCase(DEMO_ME, true)); S.protect([{ id: DEMO_ME.id, name: 'You' }]); S.arm(); const kid = await E.planSwitch(t2, 'k1'); await E.runCuts(t2, [kid]); const pid = t2.w.ca[0].id, theirs = JSON.parse(caseFile(c())), k1 = () => c().cuts.find((k) => k.id === kid);
    const merge = (f) => { const x = structuredClone(theirs); f?.(x.cuts[0]); C.setCase(C.newCase(DEMO_ME, true)); openFile(JSON.stringify(x), 'k1.json'); return k1(); };
    const m1 = merge(), u1 = m1.changes[0].undo; ok(m1.file && u1?.length === 1 && u1[0].u === `/v1.0/identity/conditionalAccess/policies/${pid}` && S.isKnown(u1[0]) && E.undoable(m1).length === 1, 'a K1 block from a colleague’s file can be undone, and its undo names the real policy', u1);
    const sent = [], real = globalThis.fetch; globalThis.fetch = async (u, o) => { sent.push(`${o.method} ${u} ${o.body}`); return new Response(null, { status: 204 }); }; await E.undo(new P.LiveApi(DEMO_ME, 'contain', async () => 'tok'), kid); globalThis.fetch = real;
    ok(sent.filter((x) => !x.startsWith('GET')).join() === `PATCH https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies/${pid} {"state":"disabled"}` && k1().state === 'undone', 'and that is what goes out', sent);
    merge(); await E.undo(t2, kid); ok(t2.w.ca[0].state === 'disabled', 'in the practice tenant it switches the block off');
    for (const made of [undefined, '', '..', `${pid}/x`, `${pid}?x=1`, '{id}', 7, {}]) ok(!merge((x) => (x.results.block.made = made)).changes[0].undo, `with ${JSON.stringify(made)} in place of the ID, no undo is offered`);
    ok(!merge((x) => (x.changes[0].undo[0].b = { state: 'enabled' })).changes[0].undo && !merge((x) => delete x.results).changes[0].undo, 'nor for contents that K1 never sends, or without results');
  }
  C.setCase(mine);
}

console.log('\nwhat could leave a tenant in another state than the console says');
{
  const Z = await v.ssrLoadModule('/src/console/session.ts'), G = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`, CAP = '/v1.0/identity/conditionalAccess/policies', kept = c(), k = (id) => c().cuts.find((x) => x.id === id);
  // timers run a thousand times faster in here, so that waiting for Microsoft doesn't take minutes
  const fast = async (f) => { const real = globalThis.setTimeout; globalThis.setTimeout = (g, ms, ...a) => real(g, (ms ?? 0) / 1000, ...a); try { return await f(); } finally { globalThis.setTimeout = real; } };
  const person = [{ id: G(1001), name: 'Emergency 1' }], fresh = (api, more = {}) => { C.setCase({ ...C.newCase(DEMO_ME, true), emergency: person, ...more }); Z.setSession({ api, own: undefined, state: 'ready' }); Z.protectNow(); S.arm(); };

  { // the console's own app
    const t = new DemoApi(0); fresh(t); Z.setSession({ own: APP }); Z.protectNow(); ok(S.isProtected(APP) === 'This console', 'the console’s own app is protected');
    Z.setEmergency([...person, { id: G(1002), name: 'Emergency 2' }]); ok(S.isProtected(APP) === 'This console' && S.isProtected(G(1002)) && S.isProtected(DEMO_ME.id), 'and still is after an emergency account was named');
    C.addEntity({ kind: 'app', ref: APP, name: 'contoso-deploy', verdict: 'confirmed' }, 'x'); await E.makePlans(t); ok(c().cuts.length > 3 && c().cuts.flatMap((x) => x.changes).every((x) => x.who !== APP) && c().cuts.some((x) => x.warn.some((y) => /This console is protected/.test(y))), 'so no cut of it is planned', c().cuts.map((x) => [x.t, x.changes.length]));
    Z.setEmergency([]); ok(S.isProtected(APP) && !S.isProtected(G(1001)), 'also when an emergency account is removed'); Z.disconnect(); ok(!Z.getSession().own, 'another tenant starts without it'); await new Promise((r) => setTimeout(r, 20));
  }
  { // a run that the page didn't live to finish
    const t = new DemoApi(0); fresh(t, { entities: [{ id: 'user:' + G(232), kind: 'user', ref: G(232), name: 'dana.reyes@contoso.com', facts: [], verdict: 'confirmed', why: [], added: '' }, { id: 'mi:' + MI, kind: 'mi', ref: MI, name: 'id-app', facts: [], verdict: 'confirmed', why: [], added: '' }] });
    await E.makePlans(t); const id = 'azure:mi:' + MI, two = () => k(id).changes.filter((x) => !x.off), [a, b] = two(), ras = () => t.w.ras.filter((r) => r.properties.principalId === MI).length, had = ras();
    // the first change went out and its answer never came, the second was never sent
    await t.send(a.call); const saved = structuredClone(c()); Object.assign(saved.cuts.find((x) => x.id === id), { state: 'running', ran: new Date().toISOString(), results: { [a.id]: { s: 'running' }, [b.id]: { s: 'waiting' } } });
    const open = (x, notes = []) => { C.setCase(C.recover(structuredClone(x), notes)); return k(id); }, cut1 = open(saved);
    ok(cut1.state === 'partly' && cut1.stopped && JSON.stringify(C.reached(cut1)) === '{"sent":0,"unknown":1,"failed":0,"left":1}' && c().log.some((e) => e.bad && /^Interrupted/.test(e.t) && /0 sent, 1 unknown, 0 failed, 1 not sent/.test(e.d)), 'a case that was saved in the middle of a run says how far it got', [cut1.state, cut1.results]);
    ok(E.undoable(cut1).map((x) => x.id).join() === a.id, 'what may have been sent can be undone');
    ok(R.statusUpdate(c(), 'x').includes('0 of 1 cuts are in place'), 'the update for others doesn’t count it as in place');
    await E.undo(t, id); ok(ras() === had && k(id).state === 'undone' && !k(id).stopped, 'and the undo brings it back', k(id));
    await t.send(a.call); open(saved); await E.retry(t, id); ok(k(id).state === 'done' && !k(id).stopped && ras() === 0 && k(id).results[a.id].s === 'done', '“Try again” sends the rest', [k(id).state, k(id).results]);
    await E.undo(t, id); ok(ras() === had, 'and undo afterwards still brings back what was sent before the page closed', [ras(), had]);
    for (const x of two()) await t.send(x.call); open({ ...saved, cuts: saved.cuts.map((x) => (x.id === id ? { ...x, results: Object.fromEntries(two().map((y) => [y.id, { s: 'running' }])) } : x)) }); await E.verify(t, id); ok(k(id).state === 'done' && !k(id).stopped, 'reading it back settles it when all of it can be seen', [k(id).state, k(id).checks]);
    // notes written after the case was saved
    const ev = { id: 'ev-1', at: new Date().toISOString(), k: 'change', t: 'x', who: 'You' }, first = { ...saved, cuts: saved.cuts.map((x) => (x.id === id ? { ...x, results: Object.fromEntries(two().map((y) => [y.id, { s: 'waiting' }])) } : x)) }, nt = (x, r, more) => ({ case: saved.id, cut: id, ch: x.id, r, ...more });
    const cut2 = open(first, [nt(a, { s: 'done', rid: 'r1' }, { ev }), nt(b, { s: 'running' })]); ok(cut2.results[a.id].s === 'done' && cut2.results[b.id].s === 'unknown' && c().log.some((e) => e.id === 'ev-1'), 'what was sent after the last save isn’t called unsent', cut2.results);
    ok(open(first, [{ ...nt(a, { s: 'done' }), case: 'other' }]).results[a.id].s === 'waiting', 'notes of another case are left alone'); const none = open(first); ok(none.state === 'failed' && none.stopped && !E.undoable(none).length, 'a run that sent nothing says so', none.state);
    ok(open({ ...first, cuts: first.cuts.map((x) => (x.id === id ? { ...x, state: 'ready', ran: undefined, results: {} } : x)) }, [nt(a, { s: 'running' })]).stopped, 'a note counts even if the start of the run was never saved');
    // new keys can't be seen, so no check may call them replaced
    C.setCase({ ...C.newCase(DEMO_ME, true), entities: [{ id: 'webapp:x', kind: 'webapp', ref: t.w.res.find((r) => r.name === 'app-portal1').id, name: 'app-portal1', facts: [], verdict: 'confirmed', why: [], added: '' }] }); await E.makePlans(t); await E.runCuts(t, ['web-stop:webapp:x']); C.patchCut('web-stop:webapp:x', (x) => ({ state: 'partly', results: { ...x.results, 'app-portal1-pw': { s: 'unknown' } } })); await E.verify(t, 'web-stop:webapp:x'); ok(k('web-stop:webapp:x').state === 'partly', 'a password that may not have been replaced isn’t called replaced', k('web-stop:webapp:x').results);
    // a file that a colleague saved in the middle of a run
    const { openFile, caseFile } = await v.ssrLoadModule('/src/console/share.ts'), text = caseFile(saved); C.setCase(C.newCase(DEMO_ME, true)); openFile(text, 'x.json'); ok(k(id).state === 'partly' && k(id).stopped && C.reached(k(id)).unknown === 2, 'in a file from a colleague, everything without an answer is unknown', k(id).results);
  }

  // K1 and K2 against a made-up Microsoft that carries a request out and still answers with an error
  const live = async (f, o = {}) => fast(async () => {
    const pol = o.pol ?? [], sent = [], real = globalThis.fetch, say = (b, s = 200) => new Response(b === undefined ? null : JSON.stringify(b), { status: s }); let lag = o.lag ?? 0, errors = o.errors ?? 1;
    globalThis.fetch = async (u, q) => {
      const path = u.replace('https://graph.microsoft.com', ''), body = q.body && JSON.parse(q.body); sent.push(`${q.method} ${path}`);
      if (path === CAP && q.method === 'POST') { const no = errors-- > 0; if (!no || o.does !== false) pol.push({ ...body, conditions: { ...body.conditions, locations: null, userRiskLevels: [], '@odata.context': 'x' }, id: G(700 + pol.length) }); return no ? say({ error: { code: 'x', message: 'busy' } }, o.status ?? 503) : say(pol.at(-1), 201); }
      if (path === CAP) return o.blind ? say({}, 403) : say({ value: lag-- > 0 ? [] : pol });
      if (path.startsWith(CAP)) { Object.assign(pol.find((p) => path.endsWith(p.id)), body); return say(undefined, 204); }
      return o.more?.(path, q) ?? say({ value: [] });
    };
    const api = new P.LiveApi(DEMO_ME, 'contain', async () => 'tok'); fresh(api);
    try { await f(api, { pol, sent, on: () => pol.filter((p) => p.state === 'enabled').length, posts: () => sent.filter((x) => x === `POST ${CAP}`).length }); } finally { globalThis.fetch = real; }
  });
  const pull = async (api) => { const id = await E.planSwitch(api, 'k1'); await E.runCuts(api, [id]); return id; };
  await live(async (api, w) => {
    const id = await pull(api); ok(w.on() === 1 && w.posts() === 1 && k(id).state === 'done' && k(id).results.block.made === w.pol[0].id, 'a block that Microsoft makes and answers with a 503 is found, and not made twice', [w.sent, k(id)]);
    await E.undo(api, id); ok(!w.on() && k(id).state === 'undone' && !k(id).checks.length, 'and undo switches it off', k(id));
  }, { lag: 2 });
  await live(async (api, w) => { const id = await pull(api); ok(w.on() === 1 && w.posts() === 2 && k(id).state === 'done', 'one that Microsoft really didn’t make is asked for once more', w.sent); }, { does: false });
  await live(async (api, w) => { const id = await pull(api); ok(w.posts() === 2 && !w.on() && k(id).results.block.s === 'unknown' && k(id).state === 'partly', 'and then nobody claims that it is on', k(id)); await E.retry(api, id); ok(w.on() === 1 && k(id).state === 'done', '“Try again” puts it on later', k(id)); }, { does: false, errors: 2 });
  await live(async (api, w) => { const id = await pull(api); ok(w.posts() === 1 && k(id).results.block.s === 'unknown', 'when the list of policies can’t be read, a second one isn’t risked', w.sent); }, { blind: true });
  await live(async (api, w) => { await pull(api); ok(w.posts() === 2 && w.on() === 1, 'being asked to slow down is simply waited out', w.sent); }, { status: 429, does: false });
  await live(async (api, w) => {
    const id = await pull(api); w.pol.push({ ...structuredClone(w.pol[0]), id: G(790) }); await E.undo(api, id); ok(w.on() === 1 && k(id).state !== 'undone' && /Still on/.test(k(id).results.block.e) && E.undoable(k(id)).length === 1, 'a second block with the same name keeps the switch on, in red', k(id));
    await E.undo(api, id); ok(!w.on() && k(id).state === 'undone', 'and undoing it again switches that one off', k(id));
    w.pol.push({ ...structuredClone(w.pol[0]), id: G(791), displayName: 'IR-01 Block sign-ins outside the response network', state: 'enabled' }); const id2 = await pull(api); await E.undo(api, id2); ok(k(id2).state === 'undone' && /another policy is still on: IR-01 Block sign-ins outside/.test(k(id2).checks[0]?.t), 'another policy from the playbook that is still on is named', k(id2).checks);
  }, { errors: 0 });
  await live(async (api, w) => {
    const id = await pull(api); C.edit((x) => ({ cuts: x.cuts.filter((y) => y.id !== id) })); await pull(api); ok(w.posts() === 1 && k(id).warn.some((x) => /on already/.test(x)) && k(id).state === 'done', 'a block that is on already is taken over', [w.sent, k(id).warn]);
    for (const [t, f] of [['leaves somebody else out', (p) => p.conditions.users.excludeUsers.push(G(5))], ['covers only some places', (p) => (p.conditions.locations = { includeLocations: ['x'] })], ['leaves an app out', (p) => (p.conditions.applications.excludeApplications = ['x'])], ['leaves a group out', (p) => (p.conditions.users.excludeGroups = ['x'])], ['only asks for MFA', (p) => (p.grantControls.builtInControls = ['mfa'])]]) { const p = structuredClone(w.pol[0]); f(p); ok(!A.sameBlock(p, k(id).changes[0].call), `but not one that ${t}`); }
    ok(A.sameBlock(w.pol[0], k(id).changes[0].call), 'while its own counts');
  }, { errors: 0 });
  { let n = 0; await live(async (api) => { const id = `/subscriptions/${G(1)}/providers/Microsoft.Authorization/roleAssignments/${G(2)}`, call = { plane: 'arm', m: 'DELETE', u: `${id}?api-version=x` }; C.edit(() => ({ cuts: [{ id: 'nodelete', action: 'switch:nodelete', target: 'tenant', t: 'x', feels: '', lands: '', on: true, state: 'ready', planned: '', results: {}, checks: [], changes: [{ id: 'r', t: 'role', call, undo: [{ ...call, m: 'PUT', b: { properties: {} } }] }] }] })); await E.runCuts(api, ['nodelete']); ok(k('nodelete').results.r.s === 'done' && E.undoable(k('nodelete')).length === 1, 'a role that went with an unclear first answer can still be given back', k('nodelete').results); }, { more: (path, q) => (q.method === 'DELETE' ? new Response('{}', { status: n++ ? 404 : 503 }) : undefined) }); }

  // sign everyone out: everyone, or nobody
  const people = (all, count = all) => { let read = 0; return { more: (path) => { if (!path.startsWith('/v1.0/users?')) return undefined; if (/count=true/.test(path)) return count ? new Response(JSON.stringify({ '@odata.count': count, value: [] })) : new Response('{}', { status: 400 }); const at = Number(/skip=(\d+)/.exec(path)?.[1] ?? 0), size = Math.min(999, all - at); read += size; return new Response(JSON.stringify({ value: Array.from({ length: size }, (_, i) => ({ id: G(100_000 + at + i) })), ...(at + size < all ? { '@odata.nextLink': `https://graph.microsoft.com/v1.0/users?skip=${at + size}` } : {}) })); }, read: () => read }; };
  const refuse = async (api) => E.planSwitch(api, 'k2').then(() => '', (e) => e.message);
  { const o = people(50_000); await live(async (api) => { const e = await refuse(api); ok(/^50,000 people can sign in/.test(e) && /about 42 minutes/.test(e) && /Nobody was signed out/.test(e) && !k('switch:k2') && !o.read(), 'with 50,000 people the console says so and offers no switch', e); }, o); }
  { const o = people(50_000, 0); await live(async (api) => { const e = await refuse(api); ok(/^More than 20,000 people/.test(e) && !k('switch:k2') && o.read() < 22_000, 'also when they can’t be counted first', [e, o.read()]); }, o); }
  await live(async (api) => { await E.planSwitch(api, 'k2'); const x = k('switch:k2'); ok(x.t === 'Sign out 12,000 people' && x.changes.length === 600 && x.changes.at(-1).t === 'People 11981 to 12000' && /about 10 minutes/.test(x.warn[0]), '12,000 people are all in the plan, with how long it takes', [x.t, x.changes.length, x.warn]); }, people(12_000));
  C.setCase(kept);
}

console.log('\nthe six smaller bugs');
{
  const Z = await v.ssrLoadModule('/src/console/session.ts'), G = (x) => `aaaaaaaa-0000-4000-8000-${String(x).padStart(12, '0')}`, DANA = 'dana.reyes@contoso.com';

  // one case for each tenant, in a browser storage as small as it gets
  const store = new Map(), hit = (r, k) => (r?.lo ? k >= r.lo && k <= r.hi : k === r), after = (f) => queueMicrotask(f), rest = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  globalThis.IDBKeyRange = { bound: (lo, hi) => ({ lo, hi }) };
  globalThis.indexedDB = { open: () => { const r = {}; after(() => { r.result = { close() {}, transaction: () => { let left = 0; const t = {}, end = () => setTimeout(() => { if (!left) t.oncomplete?.(); }, 0), ask = (f) => { const q = {}; left++; after(() => { q.result = f(); q.onsuccess?.(); left--; if (!left) end(); }); return q; }; end();
    t.objectStore = () => ({ get: (k) => ask(() => store.get(k)), put: (x, k) => ask(() => void store.set(k, x)), delete: (k) => ask(() => { for (const y of [...store.keys()]) if (hit(k, y)) store.delete(y); }), getAll: (k) => ask(() => [...store].filter(([y]) => hit(k, y)).sort().map(([, x]) => x)), getAllKeys: (k) => ask(() => [...store.keys()].filter((y) => hit(k, y)).sort()) }); return t; } }; r.onsuccess(); }); return r; } };
  Z.setSession({ api: null, state: 'off' }); C.setCase(C.newCase(DEMO_ME, true)); await C.leavePractice(); ok(c() === null && !store.size, 'a practice case is never saved', [...store.keys()]);
  const T = (tenant, name) => ({ ...C.newCase({ ...DEMO_ME, tenant, tenantName: name }, false), name: `Incident at ${name}` }), reload = async () => { await C.saveNow(); C.setCase(C.newCase(DEMO_ME, true)); await C.leavePractice(); return c(); };
  C.setCase(T('t1', 'One')); C.addEntity({ kind: 'ip', ref: '192.0.2.1', name: '192.0.2.1' }, 'x'); C.addEntity({ kind: 'ip', ref: '192.0.2.2', name: '192.0.2.2' }, 'x'); const first = c().id;
  ok((await C.openCase('t2')) === null && c() === null, 'another tenant has no case yet'); C.setCase(T('t2', 'Two')); await C.saveNow();
  ok((await C.keptCases()).map((k) => k.tenantName).join() === 'One' && (await reload())?.tenant === 't2', 'signing in to another tenant keeps the first case, and a reload opens the last one', [...store.keys()]);
  ok((await C.openCase('t1'))?.id === first && c().entities.length === 2, 'and signing in to the first tenant again brings its names back', c()); ok((await reload())?.tenant === 't1', 'from then on that one is open');
  // a change that was written down by itself belongs to its own case
  C.edit(() => ({ cuts: [{ id: 'k', action: 'x', target: 'y', t: 'x', feels: '', lands: '', changes: [{ id: 'a', t: 'a', call: { plane: 'graph', m: 'GET', u: '/' } }], on: true, state: 'running', results: { a: { s: 'running' } }, checks: [], planned: '' }] })); await C.saveNow(); await C.note('k', 'a');
  ok([...store.keys()].some((x) => x.startsWith(`run:${first}:`)), 'a change on its way is noted'); await C.openCase('t2'); C.log('note', 'x'); await C.saveNow(); ok([...store.keys()].some((x) => x.startsWith(`run:${first}:`)), 'and saving the case of another tenant doesn’t throw that note away', [...store.keys()]);
  await C.openCase('t1'); ok(c().cuts[0].results.a.s === 'unknown', 'so it still counts when its own case is opened', c().cuts); C.setCase(null); await C.saveNow(); await rest();
  ok(![...store.keys()].some((x) => x === 'tenant:t1' || x.startsWith(`run:${first}:`)) && store.has('tenant:t2'), 'deleting a case deletes all of it, and nothing of the others', [...store.keys()]);
  const [left] = await C.keptCases(); await C.dropCase(left); ok(!(await C.keptCases()).length && ![...store.keys()].some((x) => x !== 'last'), 'a case that is put away can be deleted too', [...store.keys()]);
  // the one slot of older versions
  store.clear(); const old = T('t3', 'Three'); store.set('open', JSON.stringify(old)); ok((await C.loadCase())?.id === old.id && !store.has('open') && store.has('tenant:t3'), 'a case saved by an older version is found and moves', [...store.keys()]);
  await C.saveNow(); store.set('open', JSON.stringify({ ...old, log: [...c().log, { id: 'late', at: new Date().toISOString(), k: 'note', t: 'late', who: 'x' }] })); ok((await reload())?.log.some((e) => e.id === 'late'), 'and what an old page saved after that is added'); C.setCase(null); await C.saveNow(); delete globalThis.indexedDB;

  // a missing sign-in for Log Analytics
  const real = globalThis.fetch, says = (b) => new Response(JSON.stringify(b), { status: 200 }); let asked = 0;
  const lv = (no) => { const a = new P.LiveApi(DEMO_ME, 'contain', async (s) => { if (no(s)) throw new P.SignInNeeded('x', 'claims'); return 'tok'; }); a.lost = () => asked++; return a; };
  globalThis.fetch = async () => says({ schema: [{ name: 'A' }], results: [{ A: 1 }] });
  try {
    const t = await lv((s) => s === P.SCOPE.logs).logs({ id: '', guid: 'g', name: 'law' }, 'T', 'x'); ok(t.via === 'graph' && t.rows.length === 1 && asked === 0, 'without a token for Log Analytics, Graph answers and nobody is asked to sign in again', [t, asked]);
    globalThis.fetch = async (u) => (/loganalytics/.test(u) ? new Response('{}', { status: 401 }) : says({ schema: [], results: [] })); await lv(() => false).logs({ id: '', guid: 'g', name: 'law' }, 'T', 'x'); ok(asked === 0, 'the same when Log Analytics refuses the token');
    await lv(() => true).logs({ id: '', guid: 'g', name: 'law' }, 'T', 'x').catch(() => {}); ok(asked === 1, 'when the whole session has ended, it still says so, once', asked);
  } finally { globalThis.fetch = real; }
  // Graph takes over in the middle of a sweep
  const viaApi = { kind: 'live', me: DEMO_ME, mode: 'contain', send: async () => ({ body: { value: [] } }), rg: async () => [], logs: async () => ({ cols: [], rows: [], via: 'graph' }), xdr: async () => ({ cols: [], rows: [] }) }, law = { id: '', guid: '', name: 'law' };
  C.setCase(C.newCase(DEMO_ME, true)); Z.setSession({ api: viaApi, state: 'ready', src: { ws: [law], use: law, tables: new Set(['AADServicePrincipalSignInLogs', 'AzureActivity', 'AuditLogs']), defender: false, notes: [] } }); await Z.sweep(['sp-new-source', 'mint-ops', 'cred-and-role'], 'x');
  ok(Z.getSession().src.notes.filter((x) => /Microsoft Graph answered/.test(x)).length === 1, 'and the page says once that Graph is reading the workspace', Z.getSession().src.notes);

  // plain names in a long paste
  const paste = async (t) => { const r = await L.resolveClues(api, one(t)); return { names: r.found.map((f) => f.e.name), notes: r.notes.join(' ') }; }, nine = `198.51.100.24 ${DANA} contoso-deploy vm-web01 id-app svc-monitor kv-app-prod app-portal1 vm-db01`;
  const ten = await paste(`${nine} stappprod`); ok(new Set(ten.names).size === 10 && ten.names.includes('stappprod') && !ten.notes, 'ten values are ten names, also a plain one', ten);
  const more = await paste(`${nine} stappprod fabrikam yesterday`); ok(new Set(more.names).size === 10 && /ordinary words.*none matched: fabrikam, yesterday\./.test(more.notes), 'a word that matches nothing is named as skipped', more);
  const lines = await paste('stappprod\nfabrikam\nnorthwind'); ok(lines.names.join() === 'stappprod' && /Nothing here is called fabrikam, northwind\./.test(lines.notes), 'a list of plain names, one on each line, is a list', lines);
  const lots = await paste(Array.from({ length: 40 }, (_, i) => `ghost-${i}`).join(' ') + ' svc-monitor vm-web02'); ok(lots.names.sort().join() === 'svc-monitor,vm-web02' && /ghost-11 and 28 more/.test(lots.notes), 'names after the fifteenth are looked up too', lots);
  ok(one('Yesterday, the attacker used our web app and then went quiet, ticket 4711').length === 0, 'a sentence with commas still isn’t taken apart', one('Yesterday, the attacker used our web app and then went quiet, ticket 4711'));

  // who is offered for a result
  Z.setSession({ api, own: undefined }); C.setCase({ ...C.newCase(DEMO_ME, true), emergency: [{ id: G(1001), name: 'emergency1@contoso.onmicrosoft.com' }] });
  const t1 = { cols: [], rows: [{ Identity: APP, AppId: '22222222-aaaa-4aaa-8aaa-000000000002', Actor: DEMO_ME.upn, ActorId: DEMO_ME.id, UserPrincipalName: 'Dana.Reyes@contoso.com', ObjectId: G(232), CorrelationId: MI, ResourceId: MI, TenantId: MI }] };
  const who = await L.whoIs(api, [...H.namesIn(t1).map((x) => x.ref), ...H.idsIn(t1)]), offers = H.offer(H.namesIn(t1), who);
  ok(offers.map((x) => `${x.kind}:${x.name}`).sort().join() === `app:contoso-deploy,user:${DANA},user:you@contoso.com`, 'an ID in any column gets its name, and each account is offered once', offers); ok(offers.find((x) => x.name === DANA).refs.length > 1, 'and every spelling of it counts as the same one');
  ok(!H.idsIn(t1).includes(MI), 'IDs of requests, resources and tenants aren’t taken for people');
  ok(Z.offLimits(offers.find((x) => x.ref === DEMO_ME.id)) === 'your own account' && Z.offLimits({ ref: DEMO_ME.upn, name: DEMO_ME.upn }) && Z.offLimits({ ref: G(1001), name: 'x' }) === 'emergency account' && !Z.offLimits(offers.find((x) => x.name === DANA)), 'your own account and the emergency accounts are marked, by ID and by name');
  const ms = H.offer([{ kind: 'app', ref: G(1), name: G(1) }], new Map([[G(1), { kind: 'app', ref: G(1), name: 'Azure Portal', ms: true }], [G(2), { kind: 'app', ref: G(2), name: 'Microsoft Graph', ms: true }]])); ok(ms.length === 1 && ms[0].ms, 'an app of Microsoft’s own isn’t added to the names', ms);
  const client = await L.whoIs({ ...api, me: DEMO_ME, send: async (x) => ({ body: { value: /getByIds/.test(x.u) ? [] : [{ '@odata.type': '#microsoft.graph.servicePrincipal', id: G(5), appId: G(6), displayName: 'by client ID', servicePrincipalType: 'Application' }] } }) }, [G(6)]); ok(client.get(G(6))?.ref === G(5), 'an app that a log shows by its client ID is found as well', [...client]);

  // stopping a web app
  const web = api.w.res.find((r) => r.name === 'app-portal1'); C.setCase({ ...C.newCase(DEMO_ME, true), entities: [{ id: 'webapp:x', kind: 'webapp', ref: web.id, name: web.name, facts: [], verdict: 'confirmed', why: [], added: '' }] }); await E.makePlans(api); const stop = c().cuts.find((k) => k.action === 'web-stop'); ok(stop.changes.length > 0 && stop.on === false && c().cuts.filter((k) => k.on).every((k) => k.action !== 'web-stop'), 'stopping a web app is planned, and left for a person to switch on', stop);
  ok(R.statusUpdate(c(), '').endsWith('has changed.'), 'an update without a name doesn’t end in an empty line');
}

console.log(`\n${n} checks, ${bad} failed`); await v.close(); process.exit(bad ? 1 : 0);
