// “Is it contained?”, without a browser: cuts by the console and by hand, a way in that was missed, rights and logs that can't be read, waiting, and what people confirm. On the practice tenant.
import { createServer } from 'vite';
const v = await createServer({ configFile: false, root: import.meta.dirname + '/..', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'true', __AI_HOSTS__: '[]' }, resolve: { alias: { '#pages': import.meta.dirname + '/../src/pages.offline.ts' } } });
const [{ DemoApi, DEMO_ME }, C, E, H, S, P, A, R, F] = await Promise.all(['demo', 'case', 'engine', 'hunts', 'safety', 'proof', 'api', 'report', 'share'].map((x) => v.ssrLoadModule(`/src/console/${x}.ts`)));
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 1200)); } else console.log('  ok  ', t); };
const G = (i) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`, SUB = G(1), RG = `/subscriptions/${SUB}/resourceGroups/rg-app/providers`, DANA = G(232), KIM = G(235), APP = '33333333-aaaa-4aaa-8aaa-000000000003', MI = '44444444-aaaa-4aaa-8aaa-000000000004';
const ent = (kind, ref, name, more = {}) => ({ id: `${kind}:${ref.toLowerCase()}`, kind, ref, name, facts: [], verdict: 'confirmed', why: ['test'], added: new Date().toISOString(), ...more });
const dana = ent('user', DANA, 'dana.reyes@contoso.com'), app = ent('app', APP, 'contoso-deploy', { appId: '22222222-aaaa-4aaa-8aaa-000000000002' }), mi = ent('mi', MI, 'id-app', { facts: [['Resource', `${RG}/Microsoft.ManagedIdentity/userAssignedIdentities/id-app`]] });
const vault = ent('vault', `${RG}/Microsoft.KeyVault/vaults/kv-hr-prod`, 'kv-hr-prod'), store = ent('storage', `${RG}/Microsoft.Storage/storageAccounts/stappprod`, 'stappprod'), vm = ent('vm', `${RG}/Microsoft.Compute/virtualMachines/vm-web01`, 'vm-web01'), web = ent('webapp', `${RG}/Microsoft.Web/sites/app-portal`, 'app-portal'), all = [dana, app, mi, vault, store, vm, web];
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString(), c = () => C.getCase(), line = (id) => P.linesOf(c()).find((l) => l.id === id), state = (id) => line(id)?.s;
function start(entities, more = {}) { const api = new DemoApi(0); C.setCase({ ...C.newCase(DEMO_ME, true), entities, ...more }); S.protect([{ id: DEMO_ME.id, name: 'You' }]); return api; }
/** Runs the check, and stops the test when it sends anything that isn't a read */
async function check(api) {
  const send = api.send.bind(api), snap = JSON.stringify(api.w);
  api.send = (x, who) => { if (!S.isRead(x)) throw new Error(`not a read: ${x.m} ${x.u}`); return send(x, who); };
  try { await P.checkContainment(api, null); } finally { api.send = send; }
  if (JSON.stringify(api.w) !== snap) throw new Error('the check changed the tenant');
  return P.verdict(c());
}
const opened = () => P.linesOf(c()).filter((l) => l.s === 'open').map((l) => l.id).sort();
/** Every cut that the console has for these names, the ones that are off in advance too */
async function cutAll(api) { S.arm(); await E.makePlans(api); C.edit((x) => ({ cuts: x.cuts.map((k) => ({ ...k, on: true, changes: k.changes.map((y) => ({ ...y, off: undefined })) })) })); await E.runCuts(api, c().cuts.filter((k) => k.state === 'ready').map((k) => k.id)); S.disarm(); }

console.log('\nnothing was cut');
{
  const api = start(all, { cutAt: ago(5) }), x = await check(api);
  ok(x.level === 'open' && x.t === 'Not contained yet', 'it says so', x);
  for (const id of [`user-stop:${dana.id}`, `sessions:${dana.id}`, `directory:${dana.id}`, `user-grants:${dana.id}`, `app-stop:${app.id}`, `azure:${app.id}`, `app-creds:${app.id}`, `app-grants:${app.id}`, `directory:${app.id}`, `azure:${mi.id}`, `vaults:${mi.id}`, `mi-detach:${mi.id}`, `mi-trusts:${mi.id}`, `vault-close:${vault.id}`, `storage-close:${store.id}`, `vm-fence:${vm.id}`, `vm-scripts:${vm.id}`, `web-stop:${web.id}`]) ok(state(id) === 'open', `open: ${line(id)?.t} (${id.split(':')[0]})`, line(id));
  ok(/app-storage-writers/.test(line(`azure:${mi.id}`).d), 'a role that comes through a group counts too', line(`azure:${mi.id}`));
  ok(state(`storage-keys:${store.id}`) === 'blind', 'keys of unknown age aren’t called closed', line(`storage-keys:${store.id}`));
}
console.log('\neverything was cut by the console');
let good;
{
  const api = start(all); await cutAll(api); const x = await check(api); good = api;
  ok(!opened().length, 'nothing is open any more', P.linesOf(c()).filter((l) => l.s === 'open'));
  ok(x.level === 'rest' && !/^Contained/.test(x.t), 'but it isn’t called contained while tokens can live', x);
  ok(state('hold') === 'wait' && Math.abs(Date.parse(line('hold').until) - Date.now() - 25 * 36e5) < 6e4, 'a managed identity makes the wait 25 hours', line('hold'));
  ok(state(`sas:${store.id}`) === 'shut' && state(`storage-keys:${store.id}`) === 'shut', 'keys and SAS links', [line(`sas:${store.id}`), line(`storage-keys:${store.id}`)]);
  ok(!P.answerable(line('hold')), 'nobody can argue a wait away');
  const w = P.verdict(c(), Date.now() + 26 * 36e5);
  ok(w.level === 'old' && /waiting time is over/i.test(w.t), 'after the wait it asks for one more check', w);
  // a role comes back
  api.w.ras.push({ id: `/subscriptions/${SUB}/providers/Microsoft.Authorization/roleAssignments/${G(9999)}`, properties: { roleDefinitionId: `/x/roleDefinitions/8e3af657-a8ff-443c-a75c-2fe8c4bcb635`, principalId: APP, principalType: 'ServicePrincipal', scope: `/subscriptions/${SUB}` } });
  const y = await check(api);
  ok(y.level === 'open' && opened().join() === `azure:${app.id}` && /Owner/.test(line(`azure:${app.id}`).d), 'a role that comes back is found, and named', [opened(), line(`azure:${app.id}`)]);
  api.w.ras.pop();
  // the list of resources lags behind: it still shows a role that is gone
  const rg = api.rg.bind(api);
  api.rg = async (q) => { const l = await rg(q); return /roleassignments/i.test(q) && q.includes(APP) ? [...l, { id: `/subscriptions/${SUB}/providers/Microsoft.Authorization/roleAssignments/${G(9998)}`, principalId: APP, scope: `/subscriptions/${SUB}`, role: '/x/roleDefinitions/acdd72a7-3385-48ef-bd42-f606fba81ae7', properties: { principalId: APP } }] : l; };
  await check(api);
  ok(state(`azure:${app.id}`) === 'shut', 'a role that only the slow list still shows isn’t called open', line(`azure:${app.id}`));
}
console.log('\ncut by hand, without the console');
{
  const api = start([dana], { cutAt: ago(200) }), u = api.w.users.find((y) => y.id === DANA);
  u.accountEnabled = false; u.signInSessionsValidFromDateTime = ago(300); api.w.eligible = []; api.w.grants = [];
  let x = await check(api);
  ok(opened().join() === `sessions:${dana.id}`, 'sessions that were ended before the cut don’t count', opened());
  u.signInSessionsValidFromDateTime = ago(199); x = await check(api);
  ok(!opened().length && state('hold') === 'shut', 'then everything is closed, and 90 minutes are over', P.linesOf(c()));
  ok(x.level === 'rest' && x.left.ask === 5, 'five things are left for people', x);
  for (const l of P.linesOf(c()).filter((y) => y.s === 'ask' && P.answerable(y))) P.answer(l, 'Checked with the network team', 'Lee');
  ok(P.verdict(c()).left.ask === 1, 'the tasks for people can’t be waved through here', P.verdict(c()));
  C.edit((k) => ({ tasks: ['methods', 'devices'].map((t) => ({ id: `${t}:${dana.id}`, t, who: '', done: true })) }));
  const z = P.verdict(c());
  ok(z.level === 'done' && /^Contained, as far as/.test(z.t), 'now it’s contained, as far as this can see', z);
  const doc = P.proofHtml(c());
  ok(/Contained, as far as this check can see/.test(doc) && /Checked with the network team/.test(doc) && /Practice case/.test(doc) && !/<script/i.test(doc), 'the page for the customer says it, with who confirmed what');
  ok(/## Is it contained\?/.test(R.reportMarkdown(c())) && /Lee: Checked with/.test(R.reportMarkdown(c())), 'so does the report');
  // the same case as a file, in a colleague's console
  const raw = F.caseFile(c()), other = c();
  C.setCase({ ...other, proof: undefined, answers: undefined, log: [] }); F.openFile(raw, 'x.json');
  ok(P.verdict(c())?.level === 'done', 'a case file brings the check along', P.verdict(c()));
  C.setCase({ ...other, proof: undefined, answers: undefined }); F.openFile(JSON.stringify({ ...JSON.parse(raw), proof: { at: 1, lines: 'x' }, answers: { hold: 'yes' } }), 'x.json');
  ok(!c().proof && !Object.keys(c().answers ?? {}).length, 'a broken check in a file is left out', c().proof);
  C.setCase(other);
  C.addEntity({ kind: 'user', ref: KIM, name: 'admin.kim@contoso.com' }, 'found later');
  ok(P.verdict(c()).level === 'old', 'a new name makes the check out of date', P.verdict(c()));
  x = await check(api);
  ok(x.level === 'open' && state('suspects') === 'open' && !P.answerable(line('suspects')), 'a name nobody decided about keeps it open', x);
}
console.log('\nanswers hold only for what was seen');
{
  const api = start([vm], { cutAt: ago(60) }), id = `vm-fence:${vm.id}`;
  await check(api);
  P.answer(line(id), 'Isolated in Defender for Endpoint', 'Lee');
  ok(!!P.answerTo(c(), line(id)), 'a machine that was isolated another way can be settled');
  await check(api);
  ok(!!P.answerTo(c(), line(id)), 'and stays settled when nothing changed');
  api.w.res.find((r) => r.name === 'vm-web01').properties.networkProfile.networkInterfaces.push({ id: `${RG}/Microsoft.Network/networkInterfaces/vm-web02-nic` });
  await check(api);
  ok(!P.answerTo(c(), line(id)), 'a second network card asks again', line(id));
  P.answer(line(id), '   ', 'Lee');
  ok(!P.answerTo(c(), line(id)), 'an empty reason doesn’t count');
  api.w.res.find((r) => r.name === 'vm-web01').power = 'PowerState/deallocated';
  await check(api);
  ok(state(id) === 'shut', 'a machine that is shut down is closed', line(id));
}
console.log('\nwhat can’t be read is never called closed');
{
  const refuse = (api, test) => { const send = api.send.bind(api); api.send = async (x, who) => { if (test(x)) throw new A.ApiError(403, 'Forbidden', 'No access'); return send(x, who); }; };
  let api = start(all); await cutAll(api);
  refuse(api, (x) => x.plane === 'graph' && x.m === 'GET');
  await check(api);
  ok(['user-stop', 'directory', 'user-grants'].every((a) => state(`${a}:${dana.id}`) === 'blind') && state(`app-creds:${app.id}`) === 'blind', 'Graph refuses', P.linesOf(c()).filter((l) => l.target === dana.id));
  api = start(all); await cutAll(api);
  refuse(api, (x) => /getMemberGroups/.test(x.u));
  await check(api);
  ok([dana, app, mi].every((e) => state(`azure:${e.id}`) !== 'shut' && state(`vaults:${e.id}`) !== 'shut' && P.linesOf(c()).some((l) => l.id === `azure:${e.id}:gap` && l.s === 'blind')), 'groups that can’t be read', P.linesOf(c()).filter((l) => /^azure/.test(l.id)));
  api = start([app, mi, dana]); await cutAll(api);
  const send = api.send.bind(api); api.send = async (x, who) => (/^\/subscriptions\?/.test(x.u) ? { body: { value: [] }, status: 200, rid: '' } : send(x, who)); api.rg = async () => [];
  await check(api);
  ok([app, mi, dana].every((e) => state(`azure:${e.id}`) === 'blind' && state(`vaults:${e.id}`) === 'blind') && state(`mi-detach:${mi.id}`) === 'blind' && state(`azure-pim:${dana.id}`) === 'blind', 'an account that sees no subscription can’t say that no role is left', P.linesOf(c()).filter((l) => l.at === 'names'));
  api = start([dana], { cutAt: ago(200) }); api.xdr = async () => { throw new A.ApiError(403, 'Forbidden', 'No access'); }; const rg = api.rg.bind(api); api.rg = async (q) => (/operationalinsights/.test(q) ? [] : rg(q));
  await check(api);
  ok(['after-cut', 'undo-azure', 'undo-entra', 'log-gap'].every((h) => state(`log:${h}:gap`) === 'blind' && !line(`log:${h}`)), 'without logs, nobody says that nothing happened', P.linesOf(c()).filter((l) => l.at === 'logs'));
  api = start([dana], { cutAt: ago(200) }); const logs = api.logs; api.logs = async (w, q, h) => (h === 'fresh' ? { cols: ['DataType'], rows: [{ DataType: 'AuditLogs' }] } : logs(w, q, h));
  await check(api);
  ok(state('log:fresh') === 'blind' && /AzureActivity/.test(line('log:fresh').d), 'a log that stopped is called out', line('log:fresh'));
  api = start([ent('resource', `${RG}/Microsoft.Sql/servers/sql1`, 'sql1')], { cutAt: ago(200) }); await check(api);
  ok(P.linesOf(c()).some((l) => l.id.startsWith('none:') && l.s === 'blind'), 'a kind of resource that the console can’t check says so');
}
console.log('\nAzure roles that a person can switch on');
{
  const api = start([dana], { cutAt: ago(200) }), send = api.send.bind(api);
  api.send = async (x, who) => (/roleEligibilityScheduleInstances\?api-version/.test(x.u) ? { body: { value: [{ properties: { principalId: DANA, roleDefinitionId: '/x/roleDefinitions/8e3af657-a8ff-443c-a75c-2fe8c4bcb635', scope: `/subscriptions/${SUB}` } }, { properties: { principalId: KIM, roleDefinitionId: '/x', scope: '/' } }] }, status: 200, rid: '' } : send(x, who));
  await check(api);
  ok(state(`azure-pim:${dana.id}`) === 'open' && /^Owner on subscription/.test(line(`azure-pim:${dana.id}`).d) && !/;/.test(line(`azure-pim:${dana.id}`).d), 'found, once, and only this person’s', line(`azure-pim:${dana.id}`));
}
console.log('\nreading the logs');
{
  const f = (rows, more = {}) => ({ hunt: 'after-cut', src: 'sentinel', state: rows.length ? 'hit' : 'none', n: rows.length, table: { cols: [], rows }, names: [], at: '', ...more }), landed = ago(60), row = (Outcome, min) => ({ Outcome, Plane: 'Key Vault', LastSeen: ago(min) }), of = (l) => P.readLog('after-cut', l, landed).map((x) => x.s).join();
  ok(of([f([row('Allowed', 5)])]) === 'open', 'allowed after the last cut had landed: a way in');
  ok(of([f([row('Allowed', 55)])]) === 'look', 'allowed while the last cut was still landing: look');
  ok(of([f([{ Outcome: 'Allowed', Plane: 'Key Vault' }])]) === 'open', 'allowed at an unknown time counts as open');
  ok(of([f([row('Refused', 5)])]) === 'shut', 'only refused: closed');
  ok(of([f([row('Failed, not refused', 5)])]) === 'look' && of([f([row('Started, no result yet', 5)])]) === 'look', 'failed or unfinished isn’t refused');
  ok(of([f([row('Refused', 5)], { table: { cols: [], rows: [row('Refused', 5)], cut: true } })]) === 'look', 'more rows than were kept: look');
  ok(of([f([]), f([], { src: 'defender', state: 'error', note: 'no answer' })]) === 'shut,blind', 'one source that couldn’t look is said beside the other');
  ok(of([f([], { note: 'Only part of the picture: StorageBlobLogs isn’t collected.' })]) === 'shut,blind', 'a table that isn’t collected is said');
  ok(of([]) === 'blind', 'no source at all');
  ok(P.readLog('undo-azure', [f([{ TimeGenerated: ago(3) }], { hunt: 'undo-azure' })], landed).map((x) => x.s).join() === 'look', 'a change by somebody else: look');
}
console.log('\nthe page for the customer');
{
  const evil = '<img src=x onerror=alert(1)>"\'&', api = start([{ ...dana, name: evil }], { cutAt: ago(200), name: evil }); C.edit(() => ({ tenantName: evil }));
  await check(api); P.answer(line('people:replay'), evil, evil);
  const doc = P.proofHtml(c());
  ok(!doc.includes('<img') && doc.includes('&#60;img'), 'names can’t put code into it');
  const empty = start([], { cutAt: ago(5) }); void empty;
  ok(P.verdict(c()) === undefined, 'no check, no verdict');
}
console.log(`\n${n - bad} of ${n} checks passed`);
await v.close();
process.exit(bad ? 1 : 0);
