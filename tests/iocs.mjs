// The page with the published indicators: the data behind it, what gets copied, and the warnings. The KQL itself runs in tests/iocs/run.py, on Microsoft's own engine.
import { createServer } from 'vite';
import fs from 'node:fs';
import net from 'node:net';
const root = import.meta.dirname + '/..';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const none = (list, t) => ok(!list.length, t, list);
const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { FIRST, KINDS, SURE, TOOLS, WARN, ageOf, choose, csv, defang, kql, lists, raw, rowsOf, usable } = await vite.ssrLoadModule('/src/iocs.ts');
await vite.close();
const d = JSON.parse(fs.readFileSync(root + '/data/iocs.json', 'utf8')), rows = rowsOf(d), now = Date.parse(d.date), page = fs.readFileSync(root + '/src/gen/pages/iocs.json', 'utf8');

// ---------- the data ----------
ok(rows.length > 7000 && rows.filter((r) => r.c >= 0).length > 5000, 'thousands of indicators', rows.length);
none(rows.filter((r) => !r.s.length || r.s.some((i) => !/^https:\/\//.test(d.sources[i]?.u) || !d.sources[i].p)).map((r) => r.v), 'every one has a source with a name and a link');
none(rows.filter((r) => !KINDS[r.k] || !r.f.length || r.f.some((t) => !TOOLS[t]) || !(r.c in SURE) || (r.g ?? []).some((g) => !WARN[g])).map((r) => r.v), 'every one has a kind, a tool, and how sure it is');
none(Object.keys(TOOLS).filter((t) => !rows.some((r) => r.f.includes(t))), 'every tool has at least one');
const seen = new Set(); none(rows.filter((r) => { const k = r.k + raw(r.v).toLowerCase(); return seen.has(k) || !seen.add(k); }).map((r) => r.v), 'nothing is listed twice');
const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|198\.1[89]|192\.0\.2|198\.51\.100|203\.0\.113|2(2[4-9]|[345]\d))\./;
none(rows.filter((r) => r.k === 'ip' && (!net.isIP(r.v) || PRIVATE.test(r.v) || /^(8\.8\.8\.8|8\.8\.4\.4|1\.[01]\.[01]\.1|9\.9\.9\.9|142\.25[01]\.|140\.82\.1[12]\d\.)/.test(r.v))).map((r) => r.v), 'every address is real, public and not one that everybody uses');
none(rows.filter((r) => ({ sha256: 64, sha1: 40, md5: 32 })[r.k] && !new RegExp(`^[0-9a-f]{${{ sha256: 64, sha1: 40, md5: 32 }[r.k]}}$`).test(r.v)).map((r) => r.v), 'every hash has its length');
none(rows.filter((r) => r.k === 'domain' && /^(.*\.)?(github\.com|microsoft\.com|google\.com|openai\.com|anthropic\.com|webhook\.site|dnslog\.cn|oast\.\w+)$/.test(r.v) && !/\.(dnslog\.cn|oast\.\w+)$/.test(r.v)).map((r) => r.v), 'no domain belongs to a service that everybody uses');
none(rows.filter((r) => [r.d, r.l].some((x) => x && (!/^20\d\d-\d\d(-\d\d)?$/.test(x) || x > d.date))).map((r) => [r.v, r.d, r.l]), 'no date lies after the day of the list');
none(rows.filter((r) => /\bDART\b|Detection and Response Team/.test(r.n ?? '')).map((r) => r.v), 'no note speaks of a team that the site leaves out');
// ---------- the page ----------
none([...page.matchAll(/https?:\/\/[^"\s\\]+/g)].map((m) => m[0]).filter((u) => rows.some((r) => r.k === 'url' && raw(r.v) === u)), 'no harmful link stands in the page as it is');
none(rows.filter((r) => ['url', 'domain'].includes(r.k) && !page.includes(JSON.stringify(defang(r.v)).slice(1, -1))).map((r) => r.v), 'links and domains are in it in a form that nothing can open');
none(rows.filter((r) => ['url', 'domain'].includes(r.k) && raw(defang(r.v)) !== r.v).map((r) => r.v), 'and a copy gives back the real one');
// ---------- age ----------
const age = (k, l, dd) => ageOf({ k, l, d: dd }, Date.parse('2027-01-01')).age;
ok(age('ip', '2026-12-20') === 'new' && age('ip', '2026-11-20') === 'aging' && age('ip', '2026-09-20') === 'old' && age('ip') === 'unknown' && age('sha256', '2026-01-01') === 'lasting' && age('domain', '2026-09-20') === 'aging' && age('ip', undefined, '2026-12') === 'new' && age('ip', '2026-08-01', '2026-12-30') === 'old', 'the age counts from the last sighting, and a hash has none');
ok(rows.some((r) => ageOf(r, now).age === 'old'), 'some addresses are marked as old');
// ---------- copying ----------
const o = { tool: '', way: 'lists', shared: false, now, page: 'https://huntartex.com/playbook/iocs/' }, first = choose(rows, FIRST, d, now);
ok(first.length > 3000 && !first.some((r) => r.c < 1), 'the page starts with what is at least of medium confidence', first.length);
const made = kql(first, d, o), blocks = [...made.code.matchAll(/^let (\w+) = dynamic\((\[[\s\S]*?\n\])\);$/gm)].map((m) => [m[1], JSON.parse(m[2])]);
ok(blocks.length === made.lists.length && blocks.every(([name, v], i) => name === 'AIAgent_' + KINDS[made.lists[i].kind].v && v.join() === made.lists[i].values.join()), 'the lists are let statements with dynamic, and hold every value as it is', blocks.map((b) => b[0]));
ok(kql(choose(rows, { ...FIRST, tool: 'artex', kind: 'ip' }, d, now), d, { ...o, tool: 'artex' }).code.includes('let ARTEX_IPs = dynamic(['), 'a list for one tool carries its name');
const shared = rows.filter((r) => r.g?.includes('shared'));
ok(shared.length > 50 && shared.every((r) => !usable(r, d, false)) && shared.some((r) => usable(r, d, true)), 'shared addresses are only copied if somebody asks for them');
none(lists(rows, d, true).lists.flatMap((l) => l.values.filter((v) => v.length < 5 || /[*<>]/.test(v) && l.kind !== 'word' || (l.kind === 'url' && /^https?:/.test(v)))), 'nothing that is too short, and no placeholder, gets copied');
ok(/may belong to somebody else by now/.test(kql(rows.filter((r) => ageOf(r, now).age === 'old'), d, o).code) && /no proof of an attack/.test(kql(choose(rows, { ...FIRST, screens: true }, d, now), d, o).code), 'the copy carries the warnings with it');
ok(choose(rows, { ...FIRST, recent: true }, d, now).every((r) => ageOf(r, now).age !== 'old') && choose(rows, { ...FIRST, q: 'hxxp://down.zhzy999[.]net' }, d, now).length > 0, 'old ones can be left out, and the search takes both ways of writing');
const table = csv(rows, d, now).trim().split('\r\n');
ok(table.length === rows.length + 1 && !table.some((l) => /^"?[=+\-@]/.test(l)), 'the .csv has a line for each, and none that a spreadsheet runs', table.length);
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
