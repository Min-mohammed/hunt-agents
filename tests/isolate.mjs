// Isolating a device in Defender for Endpoint: both ways, the gate, the plan, the check, the release, and the setup script.
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
const v = await createServer({ configFile: false, root: import.meta.dirname + '/..', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'true', __AI_HOSTS__: '[]' }, resolve: { alias: { '#pages': import.meta.dirname + '/../src/pages.offline.ts', '#console': import.meta.dirname + '/../src/console/none.ts', '#ai': import.meta.dirname + '/../src/console/no-ai.ts' } } });
const [{ DemoApi, DEMO_ME }, C, E, L, S, A, P, D, I, R, F, U] = await Promise.all(['demo', 'case', 'engine', 'clues', 'safety', 'actions', 'api', 'devices', 'isolate', 'ready', 'proof', 'setup'].map((x) => v.ssrLoadModule(`/src/console/${x}.ts`)));
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const BUILD = 'b1'.repeat(20), act = A.actionById['device-isolate'], c = () => C.getCase();
const fresh = async (...names) => { const api = new DemoApi(0); C.setCase(C.newCase(DEMO_ME, true)); S.disarm(); S.protect([{ id: DEMO_ME.id, name: 'You' }]); for (const x of names) for (const f of (await L.resolveClues(api, L.readClues(x))).found) C.addEntity({ ...f.e, verdict: 'confirmed' }, f.why); return api; };
const cut = (name, a = 'device-isolate') => c().cuts.find((k) => k.action === a && c().entities.find((e) => e.id === k.target)?.name.startsWith(name));

console.log('\nthe gate');
const good = [I.isolate(BUILD), I.release(BUILD), I.byRule(BUILD)];
ok(good.every(S.isKnown) && good.every((x) => !S.isRead(x)), 'knows both orders and the rule, and takes them for changes');
const rule = (f) => { const x = structuredClone(I.byRule(BUILD)); f(x.b); return x; };
const wrong = {
  'another kind of isolation': { ...good[0], b: { ...good[0].b, IsolationType: 'Selective' } }, 'a comment of its own': { ...good[0], b: { ...good[0].b, Comment: 'x' } }, 'one field more': { ...good[0], b: { ...good[0].b, ExternalId: '1' } },
  'another order': { ...good[0], u: `/api/machines/${BUILD}/offboard` }, 'a script': { ...good[0], u: `/api/machines/${BUILD}/runliveresponse` }, 'a name instead of an ID': { ...good[0], u: '/api/machines/build01/isolate' }, 'a question mark': { ...good[0], u: good[0].u + '?a=1' }, 'the order at Graph': { ...good[0], plane: 'graph' },
  'a rule for every device': rule((b) => { b.queryCondition.queryText = b.queryCondition.queryText.replace(/ and DeviceId == "\w+"/, ''); }), 'a rule with a longer query': rule((b) => { b.queryCondition.queryText += '\n| union DeviceInfo'; }), 'a rule that runs more often': rule((b) => { b.schedule.frequency = 'PT1H'; }), 'a rule with one action more': rule((b) => { b.detectionAction.automatedActions.disableUsers = []; }),
  'a rule being changed': { ...good[2], m: 'PATCH', u: `${good[2].u}/x` }, 'a rule being deleted': { plane: 'graph', m: 'DELETE', u: `${good[2].u}/x` },
};
for (const [t, x] of Object.entries(wrong)) ok(!S.isKnown(x), `refuses ${t}`);
S.disarm(); let e1; try { S.guard(good[0]); } catch (e) { e1 = e; } ok(e1?.name === 'Blocked', 'nothing goes out while it is locked');
S.arm(); let old; try { S.guard(I.byRule(BUILD, Date.now() - 19.5 * 3600e3)); } catch (e) { old = e.message; } ok(/too old/.test(old ?? ''), 'a rule from an old plan is refused, because it would find nothing', old);
const b = good[2].b; ok(Math.abs(I.ruleEnds(b) - Date.now() - I.LASTS) < 5000 && I.LASTS < 24 * 3600e3 && b.schedule.frequency === 'P1D', 'a rule stops finding the device before its second run');

console.log('\nthe names');
let api = await fresh('build01');
ok(c().entities.length === 1 && c().entities[0].kind === 'device' && c().entities[0].ref === BUILD, 'a pasted name is found in Defender', c().entities);
ok((await L.resolveClues(api, L.readClues(`${BUILD} and vm-web01`))).found.map((x) => x.e.kind).sort().join() === 'device,vm', 'so is an ID from Defender, next to a machine in Azure');
ok((await L.resolveClues(api, L.readClues('nothing-77 nobody-78'))).notes.join().includes('nothing-77'), 'and a name that nobody knows is still said');
const no = await L.resolveClues(Object.assign(new DemoApi(0), { xdr: async () => { throw new P.ApiError(403, 'Forbidden', 'no'); } }), L.readClues('build01 vm-web01')); ok(no.found.length === 1 && /build01/.test(no.notes.join()), 'without Defender, the other names are still found', no);
const d = (o) => ({ id: 'x', name: 'a.corp.com', on: true, awake: true, azure: '', seen: '', users: [], ...o });
ok(D.oneDevice([d(), d({ id: 'y', awake: false })], 'a')?.id === 'x' && !D.oneDevice([d(), d({ id: 'y', name: 'a.other.com' })], 'a') && D.oneDevice([d(), d({ id: 'y', name: 'a.other.com' })], 'a.other.com')?.id === 'y' && !D.oneDevice([d({ on: false })], 'a'), 'one name that could mean two devices means none');
ok(!/"; drop|\\/.test(D.deviceQuery(['a"; drop', "b\\'"])) && /dynamic\(\["a drop","b"\]\)/.test(D.deviceQuery(['a"; drop', "b\\'"])), 'a name can’t change the question', D.deviceQuery(['a"; drop', "b\\'"]).split('\n')[0]);
ok([['', undefined], ['{"Isolation":"Isolated"}', true], ['Isolated', true], ['{"IsIsolated":"false"}', false], ['NotIsolated', false], ['Unisolated', false], ['{"Contained":true}', undefined]].every(([x, y]) => D.readStatus(x) === y), 'the table’s own words', ['', '{"Isolation":"Isolated"}', 'Isolated', '{"IsIsolated":"false"}', 'NotIsolated', 'Unisolated', '{"Contained":true}'].map(D.readStatus));

console.log('\nDefender’s own interface');
await E.makePlans(api); const p = cut('build01');
ok(p.state === 'ready' && p.on && p.changes.length === 1 && p.changes[0].call.u === `/api/machines/${BUILD}/isolate` && p.changes[0].undo[0].u.endsWith('/unisolate') && E.phaseOf(p) === 3, 'one order, which can be taken back', p);
ok(!api.w.orders.length, 'planning sends nothing');
S.arm(); await E.runCuts(api, [p.id]); let k = cut('build01');
ok(k.state === 'done' && k.checks[0].ok === true && !k.checks[0].soon, 'it goes out, and is looked at until the device has it', k.checks);
ok(api.w.orders.length === 1 && c().log.some((x) => x.call === `POST api.security.microsoft.com/api/machines/${BUILD}/isolate`), 'the timeline names the request');
const again = await act.plan(api, c().entities[0], c()); ok(!again.changes.length && /already/.test(again.warn.join()), 'isolated already, so there is nothing to do');
await E.undo(api, k.id); k = cut('build01'); ok(k.state === 'undone' && api.w.orders.at(-1).type === 'Unisolate', 'and released again', k);
await E.makePlans(api); ok(cut('build01').state === 'ready' || cut('build01').changes[0].was !== undefined, 'after that it can be planned again');

api = await fresh('build01'); await E.makePlans(api); S.arm(); const pend = api.w.orders; await api.send(I.isolate(BUILD)); const two = await act.plan(api, c().entities[0], c()); ok(!two.changes.length && /hasn’t answered/.test(two.warn.join()), 'somebody else’s order isn’t sent twice', two);
pend[0].status = 'Failed'; const three = await act.check(api, c().entities[0], cut('build01')); ok(three[0].ok === false && /Failed/.test(three[0].d), 'a device that refused is said', three);
pend[0].status = 'Succeeded'; pend[0].creationDateTimeUtc = new Date(Date.now() - 8 * 864e5).toISOString(); ok((await act.check(api, c().entities[0], cut('build01')))[0].ok === false, 'after seven days, Defender has let it go');

console.log('\nwhat isn’t isolated by itself');
api = await fresh('dc01', 'you-laptop', 'printer-3f'); await E.makePlans(api);
ok(cut('dc01').changes[0].off && /domain controller/.test(cut('dc01').warn.join()), 'a domain controller'); ok(cut('you-laptop').changes[0].off && /signed in on this device/.test(cut('you-laptop').warn.join()), 'the device you sit at'); ok(!cut('printer-3f').changes.length && /Contain device/.test(cut('printer-3f').warn.join()), 'a device without Defender');
api = await fresh('vm-db01', 'vm-web01'); await E.makePlans(api);
ok(cut('vm-db01').on && cut('vm-db01').changes.length === 1 && !cut('vm-db01', 'vm-fence').on && /left alone/.test(cut('vm-db01', 'vm-fence').warn.join()), 'a machine in Azure with Defender is isolated there, and its network card left alone', [cut('vm-db01'), cut('vm-db01', 'vm-fence').warn]);
ok(cut('vm-web01').state === 'nothing' && cut('vm-web01', 'vm-fence').on, 'one without Defender is cut off in Azure as before');
let asked = 0; const x0 = api.xdr; api.xdr = (...a) => (a[1] === 'devices' && asked++, x0(...a)); await new Promise((r) => setTimeout(r, 1)); C.setCase({ ...c(), entities: [...c().entities] }); const twin = Object.assign(Object.create(Object.getPrototypeOf(api)), api); await E.makePlans(twin); ok(asked === 1, 'all machines are looked up with one question', asked);

console.log('\nis it contained?');
{
  const proof = async (...names) => { const a = await fresh(...names); C.setCase({ ...c(), cutAt: new Date(Date.now() - 3600e3).toISOString() }); return [a, async () => { const t = Object.assign(Object.create(Object.getPrototypeOf(a)), a); await F.checkContainment(t, null); return F.linesOf(c()).filter((l) => l.at === 'names' && /isolate|fence/.test(l.id)); }]; };
  const [a1, look1] = await proof('build01'); let l = await look1(); ok(l.length === 1 && l[0].s === 'open', 'a device that isn’t isolated is open', l);
  S.arm(); await a1.send(I.isolate(BUILD)); l = await look1(); ok(l[0].s === 'blind', 'one that was told to and hasn’t answered doesn’t count as closed', l); await look1(); l = await look1(); ok(l[0].s === 'shut', 'then it is closed', l);
  const [a2, look2] = await proof('vm-db01'); l = await look2(); ok(l.length === 1 && l[0].s === 'open', 'a machine in Azure, open', l); S.arm(); await a2.send(I.isolate('f0'.repeat(20))); await look2(); await look2(); l = await look2(); ok(l.length === 1 && l[0].s === 'shut' && /Defender/.test(l[0].t), 'and closed once Defender has isolated it', l);
}

console.log('\nthrough Microsoft Graph');
api = await fresh('build01'); api.way = { way: 'rule' }; await E.makePlans(api); const g = cut('build01');
ok(g.changes[0].call.plane === 'graph' && !g.changes[0].undo && /detection rule/.test(g.warn.join()) && g.warn.join().includes(`https://security.microsoft.com/machines/${BUILD}`), 'a rule instead, with the place to release the device', g);
S.arm(); await E.runCuts(api, [g.id]); ok(api.w.detections.length === 1 && cut('build01').state === 'done' && cut('build01').checks[0].ok === null && /hours later/.test(cut('build01').checks[0].d), 'saved, and it says that it can’t be seen yet', cut('build01').checks);
api.w.mde[0].MitigationStatus = 'Isolated'; const seen = Object.assign(Object.create(Object.getPrototypeOf(api)), api); ok((await act.check(seen, c().entities[0], cut('build01')))[0].ok === true, 'until Defender’s table shows it');
api = await fresh('build01'); api.way = { way: 'none', why: 'Nobody approved it.' }; await E.makePlans(api); ok(cut('build01').state === 'failed' && /Nobody approved it\. Until then.*security\.microsoft\.com\/machines/.test(cut('build01').warn.join()), 'with neither way, it says why and where to go', cut('build01').warn);

console.log('\nthe browser and the real service');
const net = globalThis.fetch, json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: h }), MDE = 'https://api.security.microsoft.com/';
const live = (answer, token = async () => 't') => { const l = new P.LiveApi({ upn: 'a@b.c' }, 'contain', token), log = []; l.lost = (x) => log.push(['lost', x]); globalThis.fetch = async (u, o) => { log.push([o.method, u]); return answer(u, o); }; return [l, log]; };
{
  let [l, log] = live(() => json({ value: [] })); ok((await l.door()).way === 'api' && (await l.door()).way === 'api' && log.length === 1 && log[0][1].startsWith(MDE), 'Defender answers, so that way is taken, and remembered', log);
  [l, log] = live((u) => { if (u.startsWith(MDE)) throw new TypeError('Failed to fetch'); return json({ value: [] }); }); const r = await l.door(); ok(r.way === 'rule' && !r.why, 'the browser isn’t allowed to, so Graph is taken', [r, log]);
  [l, log] = live((u) => (u.startsWith(MDE) ? json({ error: { code: 'Forbidden', message: 'Missing application scopes' } }, 403) : json({ value: [] }))); const r2 = await l.door(); ok(r2.way === 'rule' && /Missing application scopes/.test(r2.why), 'a permission that is missing is said', r2);
  const need = async (s) => { if (s.includes('securitycenter')) throw new P.SignInNeeded('Microsoft wants you to sign in again (AADSTS65001). Nothing was changed.'); return 't'; };
  [l, log] = live(() => json({ error: { code: 'Forbidden', message: 'no' } }, 403), need); const r3 = await l.door(); ok(r3.way === 'none' && /setup script again.*AADSTS65001/.test(r3.why) && !log.some((x) => x[0] === 'lost'), 'without an approval nobody is sent to sign in again', [r3, log]);
  [l, log] = live(() => json({}, 401)); await l.send({ plane: 'mde', m: 'GET', u: '/api/machineactions' }).catch(() => {}); ok(!log.some((x) => x[0] === 'lost'), 'nor when Defender refuses the token');
  S.protect([]); S.arm(); let post = 0; [l, log] = live((u, o) => { if (u.startsWith(MDE) && o.method === 'POST') { post++; throw new TypeError('Failed to fetch'); } return json({ value: [] }); }); await l.door(); const err = await l.send(I.isolate(BUILD)).catch((e) => e); ok(err.name === 'NoAnswer' && post === 1 && (await l.door()).way === 'rule', 'an order without an answer isn’t sent twice, and the next plan takes the other way', [err.name, post]);
  ok((await l.door(true)).way === 'api', 'until somebody asks anew');
}
globalThis.fetch = net;
const can = await R.checkReady(new DemoApi(0)); ok(can.find((x) => /Isolate devices/.test(x.t))?.ok === true, 'the readiness check says whether it works');

console.log('\nthe setup script');
{
  const dir = fs.mkdtempSync(os.tmpdir() + '/isolate-');
  // a stand-in for az, in which a tenant can lack Defender
  fs.writeFileSync(dir + '/az', `#!/bin/bash\necho "$*" >> "${dir}/log"\ncase "$*" in\n*"ad sp "*fc780465*) [ -n "$HAS" ] || exit 1;;&\n*"-o none"*) ;;\n*"spa.redirectUris"*) echo '[]';;\n*"ad sp show"*"-o json"*) jq -n --arg s "$SC" '{appId:"a",oauth2PermissionScopes:($s|split(" ")|map({value:.,id:.}))}';;\n*length*) echo 1;;\n*) echo id-1;;\nesac\n`, { mode: 0o755 });
  const go = (mode, HAS) => { const s = U.setupScript(mode, 'http://localhost:8400/'); fs.writeFileSync(dir + '/log', ''); try { const out = execFileSync('bash', ['-c', s], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, HAS, SC: `${/SCOPES="([^"]+)"/.exec(s)[1]} user_impersonation Data.Read Machine.Isolate Machine.ReadWrite` } }); return { s, out, log: fs.readFileSync(dir + '/log', 'utf8') }; } catch (e) { return { s, out: `${e.stdout}${e.stderr}`, log: '', bad: true }; } };
  const on = go('contain', '1'), off = go('contain', ''), hunt = go('hunt', '1');
  ok(!on.bad && /permission grant --id id-1 --api fc780465-2017-40d4-a0c5-307022471b92 --scope Machine.Isolate Machine.ReadWrite/.test(on.log) && /CustomDetection.ReadWrite.All/.test(on.log), 'approves isolating in Defender and the rule in Graph', on.out);
  ok(!off.bad && !/permission grant.*fc780465/.test(off.log) && /no Defender for Endpoint/.test(off.out) && /App ID: +id-1/.test(off.out), 'goes on in a tenant without Defender, and says so', off);
  ok(!hunt.bad && !/fc780465|CustomDetection|DEFENDER/.test(hunt.s), 'and hunting only asks for none of it');
  fs.rmSync(dir, { recursive: true });
}
console.log(`\n${n - bad} of ${n} passed`);
await v.close();
process.exit(bad ? 1 : 0);
