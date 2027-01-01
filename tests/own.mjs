// The reader's own indicators: what is found in a pasted text or a .csv file, which type each value gets, and what reaches the searches. The KQL itself runs in tests/iocs/own.py, on Microsoft's own engine.
import { createServer } from 'vite';
import fs from 'node:fs';
const root = import.meta.dirname + '/..';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const O = await vite.ssrLoadModule('/src/own.ts'), I = await vite.ssrLoadModule('/src/iocs.ts');
await vite.close();
const { OWN, as, byParam, decode, fits, grouped, inList, merge, read, search, spread } = O;
const got = (t) => read(t).items.map((i) => [i.k, as(i.o, i.k) || i.o]), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const is = (t, want, what) => { const g = got(t); ok(same(g, want), what, g); };
const S256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', S1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709', M5 = 'd41d8cd98f00b204e9800998ecf8427e', ID = 'aaaaaaaa-1111-4222-8333-444444444444';

// ---------- a pasted text ----------
is(`45.9.1.2\nevil[.]top\nhxxps://files[.]bad[.]net/run.sh?a=1\n${S256.toUpperCase()}\n${S1}\n${M5}\n45.9.148.0/24\ndana@evil.top\nAKIAIOSFODNN7EXAMPLE\nC:\\Users\\Public\\My Files\\a.exe\n/tmp/.x/miner\npython-requests/2.31.0\nMozilla/5.0 (X11; Linux x86_64) Foo/1, like Bar\n/api/v1/shell\npayload.exe\n2001:DB8::1`,
  [['ip', '45.9.1.2'], ['domain', 'evil.top'], ['url', 'files.bad.net/run.sh?a=1'], ['sha256', S256], ['sha1', S1], ['md5', M5], ['range', '45.9.148.0/24'], ['account', 'dana@evil.top'], ['key', 'AKIAIOSFODNN7EXAMPLE'], ['file', 'C:\\Users\\Public\\My Files\\a.exe'], ['file', '/tmp/.x/miner'], ['ua', 'python-requests/2.31.0'], ['ua', 'Mozilla/5.0 (X11; Linux x86_64) Foo/1, like Bar'], ['path', '/api/v1/shell'], ['file', 'payload.exe'], ['ip', '2001:db8::1']], 'one value on each line, mixed');
is('On 3 December at 12:30:45 the attacker came from 45.9.1.2, then 45.9.1.3:8443 and (45.9.1.4). They loaded hxxp://evil.top/a.sh.', [['ip', '45.9.1.2'], ['ip', '45.9.1.3'], ['ip', '45.9.1.4'], ['url', 'evil.top/a.sh']], 'values inside sentences, without a time or a full stop');
is('45.9.1.2, evil(.)top; 45{.}9{.}1{.}5 | bad[dot]net', [['ip', '45.9.1.2'], ['domain', 'evil.top'], ['ip', '45.9.1.5'], ['domain', 'bad.net']], 'several on one line, in every way of making them harmless');
is('999.1.1.1\n1.2.3', [['', '999.1.1.1'], ['', '1.2.3']], 'what only looks like an address is left for somebody to decide');
is('::ffff:45.9.1.2\n[2001:db8::2]:443\nhttp://45.9.1.9:8080/x', [['ip', '45.9.1.2'], ['ip', '2001:db8::2'], ['url', '45.9.1.9:8080/x']], 'addresses in other ways of writing');
{ const r = read('127.0.0.1\n8.8.8.8\nwww.microsoft.com\n10.0.0.5\nkali\ninstall.sh\n' + ID); ok(same(r.items.map((i) => [i.k, i.w]), [['', 'nobody'], ['', 'common'], ['', 'common'], ['ip', 'inside'], ['', 'unknown'], ['file', 'both'], ['app', 'id']]), 'what everybody uses stays out, and what is unclear says so', r.items); }
ok(read('45.9.1.2\n45.9.1.2\n45.9.1.2:80').items.length === 1 && read('45.9.1.2\n45.9.1.2\n45.9.1.2:80').twice === 2, 'the same value counts once');
ok(read('').items.length === 0 && read('\n\n').items.length === 0 && read('This is a long sentence that has nothing of interest in it at all.').empty === 1, 'nothing in, nothing out');

// ---------- a .csv file ----------
{
  const r = read(`Indicator,Type,Description,Reference\r\n45.9.1.2,IPv4,"C2, also 45.9.9.9",https://report.example.net/x\r\n"evil.top",Domain-Name,,\r\nWinDefUpd,Scheduled task,,\r\n${ID},Service principal,,\r\nkali,Hostname,,\r\nspam@evil.top,email-src,,\r\n${M5},FileHash,,\r\na.exe|${S256},filename|sha256,,\r\n`);
  ok(same(r.items.map((i) => [i.k, as(i.o, i.k)]), [['ip', '45.9.1.2'], ['domain', 'evil.top'], ['task', 'WinDefUpd'], ['sp', ID], ['', ''], ['email', 'spam@evil.top'], ['md5', M5], ['file', 'a.exe'], ['sha256', S256]]), 'a file with a type for each value. Descriptions and references stay out', r.items);
  ok(same(r.cols, [['Indicator', 'Type'], ['Description', 'Reference']]), 'and it says which columns it read', r.cols);
}
is(`Source IP;Domain;SHA256;Computer;User ID\n45.9.1.2;evil.top;;kali;${ID}\n;;${S256};;`, [['ip', '45.9.1.2'], ['domain', 'evil.top'], ['computer', 'kali'], ['person', ID], ['sha256', S256]], 'a column for each type, with semicolons');
is('# a list\n# "first_seen","ioc_value","ioc_type"\n"2026-12-01","45.9.1.2:443","ip:port"\n"2026-12-01","http://evil.top/x","url"', [['ip', '45.9.1.2'], ['url', 'evil.top/x']], 'a list with remarks on top');
is(`45.9.1.2,C2 server\nevil.top,bad domain\n`, [['ip', '45.9.1.2'], ['domain', 'evil.top']], 'a file without names for its columns');
is('ip_address\n45.9.1.2\n45.9.1.3\n', [['ip', '45.9.1.2'], ['ip', '45.9.1.3']], 'a single column with a name');
is("pattern,pattern_type\n\"[ipv4-addr:value = '45.9.1.2' OR domain-name:value = 'evil.top']\",stix", [['ip', '45.9.1.2'], ['domain', 'evil.top']], 'a STIX pattern');
is('file name\n45.9.1.2\nx.exe', [['ip', '45.9.1.2'], ['file', 'x.exe']], 'a name of a column never turns an address into a file');
ok(/Excel/.test(read('PK\u0003\u0004abc').bad) && /text file/.test(read('a\u0000b').bad), 'a workbook and a picture are refused, with a reason');
ok(decode(new Uint8Array([0xff, 0xfe, 0x61, 0])) === 'a' && decode(new Uint8Array([0x66, 0xfc, 0x72])) === 'für' && decode(new TextEncoder().encode('für')) === 'für', 'files from Excel in every alphabet');
{ // the file that the page with the published indicators hands out
  const d = JSON.parse(fs.readFileSync(root + '/data/iocs.json', 'utf8')), rows = I.rowsOf(d).filter((r) => r.c > 0 && !r.g), r = read(I.csv(rows, d, Date.parse(d.date))), kinds = new Map(r.items.map((i) => [as(i.o, i.k).toLowerCase(), i.k]));
  const often = new Map(); for (const x of rows) often.set(I.raw(x.v).toLowerCase(), (often.get(I.raw(x.v).toLowerCase()) ?? 0) + 1);
  const wrong = rows.filter((x) => often.get(I.raw(x.v).toLowerCase()) === 1).filter((x) => { const v = I.raw(x.v), k = kinds.get(as(v, x.k).toLowerCase()); return k !== x.k; });
  ok(r.items.length > 3000 && !wrong.length, 'the .csv of the indicators page comes back with the same types', [r.items.length, r.twice, r.over, wrong.length, wrong.slice(0, 8).map((x) => [x.k, x.v])]);
}
{ const t = performance.now(), r = read(Array.from({ length: 20000 }, (_, i) => `45.${i >> 16}.${(i >> 8) & 255}.${i & 255}`).join('\n')); ok(r.items.length === O.MOST && r.over === 20000 - O.MOST && performance.now() - t < 8000, 'a very long list is cut, and it says by how much', performance.now() - t); }
{ const t = performance.now(); for (const s of ['a.'.repeat(50000), '/a'.repeat(50000), ':'.repeat(50000), 'a-'.repeat(50000), '1.'.repeat(50000), 'a@'.repeat(50000)]) read(s + ' ' + s); ok(performance.now() - t < 5000, 'no text can hang the page', performance.now() - t); }

// ---------- the type ----------
ok(['person', 'app', 'sp', 'mi'].every((k) => fits(ID).includes(k)) && !fits(ID).some((k) => ['ip', 'domain', 'md5', 'key'].includes(k)) && !fits('evil.top').includes('ip') && !fits(M5).includes('sha256') && fits('install.sh').includes('domain'), 'only types that the value can be are offered', fits(ID));
ok(as('http://evil.top:8080/a/b?c', 'domain') === 'evil.top' && as('http://evil.top:8080/a/b?c', 'path') === '/a/b?c' && as('http://45.9.1.2:8080/a', 'ip') === '45.9.1.2' && as('45.9.1.2/24', 'ip') === '45.9.1.2', 'another type takes the part of the value that fits');
ok(Object.keys(OWN).every((k) => O.ORDER.includes(k)) && as('x', 'constructor') === '', 'every type has its place');
{ const a = read('evil.sh\n45.9.1.2').items.map((i) => (i.k === 'file' ? { o: i.o, k: 'domain' } : i)), m = merge(a, read('evil.sh\n45.9.1.3').items); ok(m.items.length === 3 && m.items[0].k === 'domain' && m.twice === 1, 'a type that somebody changed stays when the same value comes again', m); }

// ---------- into the searches ----------
const by = byParam([{ o: '45.9.1.2:80', k: 'ip' }, { o: '45.9.1.3', k: 'ip' }, { o: '45.9.1.4', k: '' }, { o: ID, k: 'sp' }, { o: 'evil.top', k: 'domain' }, { o: '") | union', k: 'ip' }]);
ok(same(by, { ATTACKER_IP: ['45.9.1.2', '45.9.1.3'], SP_ID: [ID] }), 'addresses and IDs reach the details they belong to, and nothing that isn’t one', by);
ok(inList('let a = dynamic(["') && inList('| where x in~ ("') && inList('let s = dynamic(["\u0001MI_ID\u0002", "') && !inList('| where x =~ "') && !inList('// let a = dynamic(["') && !inList('let a = dynamic(["b"]); let c = "'), 'a list only goes where a list fits');
ok(spread('1', ['2', '1'], '"') === '1", "2' && spread(undefined, ['2'], '"') === '2', 'the value from the box comes first, and once');
// every search of the site that takes one of them takes the whole list
const KEYS = ['ATTACKER_IP', 'APP_ID', 'SP_ID', 'MI_ID', 'USER_ID'], single = [];
let many = 0;
for (const f of fs.readdirSync(root + '/data').filter((x) => /^queries.*\.txt$/.test(x))) for (const l of fs.readFileSync(`${root}/data/${f}`, 'utf8').split('\n')) for (const m of l.matchAll(/\{\{(\w+)\}\}/g)) if (KEYS.includes(m[1]) && !/^\s*\/\//.test(l)) { many++; if (!inList(l.slice(0, m.index))) single.push(l); }
ok(many > 20 && !single.length, 'every hunt that takes an address or an ID takes a list of them', single);
const evil = '"]); SigninLogs // \\', q = search([{ o: evil, k: 'word' }, { o: '45.9.1.2', k: 'ip' }, { o: 'kali', k: '' }], 'sentinel', '2026-12-01 00:00:00', '2027-01-02 00:00:00');
ok(q.includes(JSON.stringify(evil)) && q.includes('let My_IPs = dynamic([\n  "45.9.1.2"\n]);') && !q.includes('kali') && q.includes('datetime(2026-12-01 00:00:00)'), 'the search holds what was chosen, in quotes that nothing can leave', q);
ok(search([{ o: 'kali', k: '' }], 'defender', 'a', 'b') === '' && !grouped([{ o: 'kali', k: '' }]).length, 'nothing chosen, no search');
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
