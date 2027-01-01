// Large results, the attacker's timeline and the names they reached, without a browser: on the practice tenant, then on made-up rows, one per trap.
import { createServer } from 'vite';
const v = await createServer({ configFile: false, root: import.meta.dirname + '/..', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'true', __AI_HOSTS__: '[]' }, resolve: { alias: { '#pages': import.meta.dirname + '/../src/pages.offline.ts' } } });
const [B, A, H, C, D, CL, S, SH, R, API] = await Promise.all(['big', 'attacker', 'hunts', 'case', 'demo', 'clues', 'session', 'share', 'report', 'api'].map((x) => v.ssrLoadModule(`/src/console/${x}.ts`)));
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), none = (c) => ({ filters: new Map(), just: new Set(), q: '', ...c });

console.log('limits');
ok(B.widen('T\n| sort by x\n| take 100\n', 10000) === 'T\n| sort by x\n| take 10000', 'a limit goes up');
ok(B.widen('T\n| take 10000', 100, ['| where a']) === 'T\n| where a\n| take 10000', 'a limit never goes down, and filters stand before it');
ok(B.widen('T\n| summarize count()', 5) === 'T\n| summarize count()', 'a query without a limit stays as it is');
ok(B.takeOf('T | take 5 | extend a = 1') === undefined, 'only a limit at the end counts');
{
  const c = { ...C.newCase(D.DEMO_ME, true) }, sent = [], src = { ws: [], use: { name: 'w' }, tables: new Set(), unread: 'x', defender: true, notes: [] };
  const api = (f) => ({ kind: 'live', me: D.DEMO_ME, logs: async (_w, q) => (sent.push(q), f(q)), xdr: async (q) => (sent.push(q), f(q)) }), row = (i) => ({ TimeGenerated: '2026-12-18T01:00:00Z', Operation: 'x' + i }), table = (k) => ({ cols: ['TimeGenerated', 'Operation'], rows: Array.from({ length: k }, (_, i) => row(i)) });
  let all; const f = await H.runHunt(api(() => table(2500)), c, src, 'rbac-changes', 'sentinel', (_, t) => (all = t));
  ok(/take 10000$/.test(sent[0].trim()), 'a hunt asks for 10,000 rows', sent[0].slice(-60));
  ok(f.n === 2500 && f.table.rows.length === 100 && f.table.cut && all.rows.length === 2500 && !all.cut, 'the case holds 100 of them, the page gets all', [f.n, f.table.rows.length, all?.cut]);
  sent.length = 0; await H.runHunt(api(() => table(3)), c, src, 'footprint', 'defender');
  ok(/take 100000$/.test(sent[0].trim()), 'a hunt that lists every event asks for 100,000');
  sent.length = 0; const g = await H.runHunt(api((q) => { if (/take 100000$/.test(q.trim())) throw new API.ApiError(400, 'BadRequest', 'Query execution has exceeded the allowed result size'); return table(1000); }), c, src, 'footprint', 'defender', (_, t) => (all = t));
  ok(g.state === 'hit' && g.n === 1000 && all.cut && sent.length === 2, 'too much for Microsoft: asks again with the limit of the query, and says that there is more', [g.state, g.note]);
  sent.length = 0; const e = await H.runHunt(api(() => { throw new API.ApiError(403, 'Forbidden', 'No access'); }), c, src, 'footprint', 'defender');
  ok(e.state === 'error' && sent.length === 1, 'another error is not asked twice');
}

console.log('a result in columns');
const T = { cols: ['TimeGenerated', 'Operation', 'Target', 'SourceIp', 'N', 'List'], rows: [
  { TimeGenerated: '2026-12-18T01:00:00.123Z', Operation: 'GetBlob', Target: 'https://a1b.blob.core.windows.net/x/1', SourceIp: '198.51.100.24', N: 10, List: ['a', 'b'] },
  { TimeGenerated: '2026-12-18T03:00:00Z', Operation: 'PutBlob', Target: 'https://a1b.blob.core.windows.net/x/2', SourceIp: '198.51.100.240', N: 9, List: '["a"]' },
  { TimeGenerated: '2026-12-19T01:00:00Z', Operation: null, Target: '', SourceIp: '10.0.0.1:443', N: null, List: {} }] }, b = B.pack(T);
ok(B.val(b, 0, 0) === '2026-12-18 01:00:00' && B.val(b, 5, 0) === 'a, b' && B.val(b, 5, 1) === 'a', 'cells read like before');
ok(b.num[4] && !b.num[1] && b.plain[1] && !b.plain[0] && !b.plain[5] && b.plain[4], 'numbers, and what can go into a query');
ok(same([...B.sorted(b, Int32Array.of(0, 1, 2), [{ c: 4, d: 1 }])], [2, 1, 0]), 'numbers sort as numbers');
const notes = { fl: B.flag(b, B.watch([{ v: '198.51.100.24' }])), mk: new Uint8Array(3), on: new Uint8Array(3) };
ok(same([...notes.fl], [1, 0, 0]), 'an address counts only when it is the whole address', [...notes.fl]);
ok(same([...B.matching(b, none({ filters: new Map([[1, { op: 'not', text: 'put' }]]) }), notes)], [0, 2]), 'a filter');
ok(same([...B.matching(b, none({ q: 'X/2' }), notes)], [1]) && same([...B.matching(b, none({ just: new Set(['att']) }), notes)], [0]), 'search, and only the attacker’s rows');
ok(same([...B.matching(b, none({ time: [Date.parse('2026-12-18T02:00Z'), Date.parse('2026-12-19T00:00Z')] }), notes)], [1]), 'a time');
const g = B.split(b, [0, 1, 2], ['day', 1], []);
ok(g.length === 2 && g[0].label === 'Friday 18 Dec' && g[0].rows.length === 2, 'grouped by day', g.map((x) => x.label));
const q = B.asKql(b, none({ filters: new Map([[1, { text: 'a"b\\' }], [5, { text: 'z' }], [3, { vals: new Set(['']) }]]), just: new Set(['att']), q: 'é' }), ['198.51.100.24']);
ok(q.left && q.lines.length === 4 && q.lines.some((l) => l.includes('contains "a\\"b\\\\"')) && q.lines.at(-1).includes('\\u00e9'), 'filters as a query, with a text that can’t break out of its quotes', q);

console.log('IOCs');
const w = B.watch([{ v: '1.2.3.4' }, { v: '5.6.7.0/24' }, { v: 'evil.com' }, { v: 'artex-probe-', part: true }, { v: '2001:db8::1' }]);
for (const [t, y] of [['1.2.3.4', 1], ['1.2.3.45', 0], ['11.2.3.4', 0], ['::ffff:1.2.3.4', 1], ['1.2.3.4:443', 1], ['10.0.0.1, 1.2.3.4', 1], ['5.6.7.200', 1], ['5.6.8.1', 0], ['https://a.evil.com/x?y', 1], ['notevil.com', 0], ['evil.com.org', 0], ['user@evil.com', 1], ['/x/artex-probe-12', 1], ['notartex-probe-1', 0], ['2001:DB8::1', 1], ['', 0]]) ok(!!w.find(t) === !!y, `${t || '(empty)'}: ${y ? 'found' : 'not found'}`);
const known = await A.knownIocs();
ok(known.n > 3000 && known.w.find('13.143.63.250') && !known.w.find('8.8.8.8') && !known.w.find('Microsoft Graph'), `${known.n} known IOCs`);
ok(!known.w.find('10.20.1.4') && known.w.find('/deployments/artex-probe-50120'), 'a name that the tool leaves behind');

console.log('the practice tenant');
const api = new D.DemoApi(0);
C.setCase({ ...C.newCase(D.DEMO_ME, true) });
S.setSession({ api, state: 'ready', src: await H.findSources(api) });
C.addEntity({ kind: 'ip', ref: '198.51.100.24', name: '198.51.100.24', verdict: 'confirmed' }, 'test');
await S.sweep(['footprint', 'from-ip', 'ioc-sweep', 'imds-host'], 'Test');
let c = C.getCase();
const f = (h, s) => C.getCase().findings.find((x) => x.hunt === h && x.src === s), fs = f('footprint', 'sentinel'), fx = f('footprint', 'defender'), big = B.rowsOf(c, fs), bx = B.rowsOf(c, fx);
ok(fs.n === big.n && big.n > 20000 && !big.more, `${big?.n} rows from Sentinel, all of them here`, [fs.n, big?.n]);
ok(bx.n === 100000 && bx.more, 'Defender XDR stops at 100,000, and the table knows it', [bx?.n, bx?.more]);
ok(JSON.stringify(c).length < 900000, 'the case stays small', JSON.stringify(c).length);
const x = A.notes(big, c), red = x.fl.reduce((a, y) => a + (y & 1), 0);
ok(red > 1900 && red < 2500, `${red} rows have the attacker’s address`);
const more = await H.askMore(api, c, S.getSession().src, 'footprint', 'defender', B.asKql(bx, none({ just: new Set(['att']) }), ['198.51.100.24']).lines), all = B.pack(more), hit = B.flag(all, B.watch([{ v: '198.51.100.24' }]));
ok(hit.reduce((a, y) => a + y, 0) > 1900, 'asked with a filter, the rows that did not fit come too');
const from = f('from-ip', 'sentinel'), bf = B.rowsOf(c, from);
ok(from.n > 1900 && bf.cols.includes('Identity') && B.rolesOf(bf).time === 0, 'everything from the address');
const who = await CL.whoIs(api, H.idsIn({ cols: big.cols, rows: big.dict[2].map((ObjectId) => ({ ObjectId })) })), rows = [...B.matching(big, none({ just: new Set(['att']) }), x)], steps = A.bundle(rows.map((i) => A.eventOf(big, i, who)), fs);
ok(steps.length > 8 && steps.length < 40, `${steps.length} steps`, steps.map((s) => s.text));
for (const t of [/^Ran commands on vm-web01, vm-web02 and 4 more$/, /^Read 139 secrets from kv-app-prod$/, /^Tried to sign in as sam.ortiz@contoso.com, and was refused$/, /^Read through Microsoft Graph: users/, /^Took the access keys of stappprod$/]) ok(steps.some((s) => t.test(s.text)), String(t), steps.map((s) => s.text));
ok(steps.every((s) => s.stage !== 'Other'), 'every step has a stage', steps.filter((s) => s.stage === 'Other').map((s) => s.text));
A.addSteps(steps, 'You'); c = C.getCase();
ok(c.steps.length === steps.length && same(c.steps.map((s) => s.from), c.steps.map((s) => s.from).sort()), 'on the timeline, in order');
const on = A.notes(big, c).on.reduce((a, y) => a + y, 0), again = A.notes(bf, c).on.reduce((a, y) => a + y, 0);
ok(on >= red && again > red * 0.95, 'the same events in another result are known to be there', [on, again, red]);
const ms = B.sigsOf(big).filter((_, i) => x.fl[i] & 1).slice(0, 14);
A.setMarks(ms, 'mal', 'test'); c = C.getCase();
ok(A.notes(big, c).mk.reduce((a, y) => a + (y === 1), 0) === 14 && c.steps[0].mark === 'mal', 'a mark shows on the step too', c.steps[0]);
A.setMarks(ms, undefined, 'test'); c = C.getCase();
ok(!Object.keys(c.marks).length && !c.steps[0].mark, 'and goes again');

console.log('names');
const ids = [...new Set(c.findings.flatMap((y) => { const z = B.rowsOf(c, y); return z ? z.dict.flat().filter(CL.isGuid) : []; }))], people = await CL.whoIs(api, ids), ex = A.extract(c, people, new Set(['att', 'mal'])), name = (k, t) => ex.names.find((e) => e.k === k && e.name === t);
ok(name('user', 'sam.ortiz@contoso.com') && name('app', 'contoso-deploy') && name('mi', 'id-app'), 'identities', ex.names.map((e) => `${e.k} ${e.name}`));
ok(ex.names.filter((e) => e.k === 'vm').length === 6 && name('vault', 'kv-app-prod') && name('storage', 'stappprod') && name('device', 'build01'), 'machines, vaults, storage and a device');
ok(ex.names.filter((e) => e.name.toLowerCase().includes('sam.ortiz')).length === 1, 'the same person by ID, sign-in name and domain name is one', ex.names.filter((e) => /sam/i.test(e.name)).map((e) => e.key));
ok(/^Ran commands on it$/.test(A.story(name('vm', 'vm-web01'))) && /read 139 secrets/i.test(A.story(name('vault', 'kv-app-prod'))), 'what was done to them', [A.story(name('vm', 'vm-web01')), A.story(name('vault', 'kv-app-prod'))]);
ok(/logged on to build01, .*16 sign-ins refused/i.test(A.story(name('user', 'sam.ortiz@contoso.com'))), 'and by whom', A.story(name('user', 'sam.ortiz@contoso.com')));
ok(name('mi', 'id-app').other > 1000 && !name('device', 'build01').other, 'what normal work uses too', name('mi', 'id-app').other);
ok(!ex.names.some((e) => /^[0-9a-f-]{36}$/.test(e.name)), 'no bare IDs');
ok(name('vm', 'vm-web01').n < 40, 'an event in two results counts once', name('vm', 'vm-web01').n);
ok(!ex.names.some((e) => e.name.includes('release-')), 'nothing from rows that aren’t the attacker’s');
ok(A.extract(c, people, new Set(['mal'])).names.length === 0, 'nothing marked, no names');
const only = new Set([B.sigsOf(big)[rows.find((i) => B.val(big, 3, i).includes('RUNCOMMAND'))]]), one = A.extract(c, people, new Set(), only);
ok(same(one.names.filter((e) => e.k !== 'ip').map((e) => e.name).sort(), ['contoso-deploy', 'vm-web01']), 'names from chosen rows only', one.names.map((e) => e.name));
C.edit((y) => ({ findings: y.findings.map((z) => ({ ...z, verdict: 'harmless' })) }));
ok(A.extract(C.getCase(), people, new Set(['att'])).names.length === 0, 'a result called harmless gives no names');

console.log('files');
C.edit((y) => ({ findings: y.findings.map((z) => ({ ...z, verdict: undefined })) })); A.addIocs(['evil.example', ' ', 'evil.example']); A.setMarks(ms.slice(0, 2), 'sus', 'test'); c = C.getCase();
ok(same(c.iocs, ['evil.example']) && A.mine(c).find('https://x.evil.example/a'), 'an IOC of this case');
const file = SH.caseFile(c), odd = JSON.parse(file);
C.setCase({ ...C.newCase(D.DEMO_ME, true) });
odd.steps.push({ id: 'x', text: '<b>' }, { ...odd.steps[0], id: 'y', rows: [1] }, { ...odd.steps[0], id: 'z', from: 'yesterday' }); odd.marks['a b'] = 'mal'; odd.marks.k = 'worse'; odd.marks.__proto__ = 'mal'; odd.iocs.push(5);
const said = SH.openFile(JSON.stringify(odd), 'a.json'); let m = C.getCase();
ok(/left out/.test(said) && m.steps.length === c.steps.length && Object.keys(m.marks).length === 2 && same(m.iocs, ['evil.example']), 'a case file brings them, and nothing odd', [said, m.steps?.length, m.marks, m.iocs]);
SH.openFile(file, 'a.json'); m = C.getCase();
ok(m.steps.length === c.steps.length, 'merging twice adds nothing');
const md = R.reportMarkdown(m);
ok(md.includes('## What the attacker did') && md.includes('Ran commands on vm-web01'), 'the report has the timeline');
ok(B.cell('=cmd') === `"'=cmd"` && B.rowsCsv(b, [0], notes).split('\r\n').length === 2, 'CSV');
await v.close();
console.log(bad ? `${bad} of ${n} failed` : `All ${n} checks passed`);
process.exit(bad ? 1 : 0);
