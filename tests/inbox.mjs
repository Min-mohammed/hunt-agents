// Feedback: every query and script can be rated, the inbox keeps only what it should, and the console sends nothing.
import { createServer } from 'vite';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { letter, mail } from '../inbox/src/mail.js';
import { save } from '../inbox/src/save.js';
const root = path.resolve(import.meta.dirname, '..'), read = (f) => JSON.parse(fs.readFileSync(`${root}/${f}`, 'utf8'));
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const none = (list, t) => ok(!list.length, t, list);
const site = read('src/gen/site.json'), rated = read('src/gen/feedback.json'), names = new Set(rated.map((x) => x.id));

// ---------- the pages ----------
const without = [], unknown = [], pages = fs.readdirSync(`${root}/src/gen/pages`).map((f) => read(`src/gen/pages/${f}`));
let blocks = 0;
const walk = (list, p) => { for (const b of list) {
  for (const c of b.k === 'code' ? [b] : b.k === 'services' ? b.d.flatMap((s) => s.code) : []) { blocks++; if (!c.i) without.push([p.id, c.l, c.t]); else if (!names.has(c.i)) unknown.push(c.i); }
  if (b.k === 'tabs') b.i.forEach((x) => walk(x.b, p));
  if (Array.isArray(b.b)) walk(b.b, p);
} };
for (const p of pages) walk(p.blocks, p);
none(without.filter(([, l]) => l !== 'text'), `every one of the ${blocks} queries and scripts can be rated`);
none(without.filter(([, , t]) => !/^(First update|A practice run|SIL Open Font|Apache License)/.test(t)), 'only a letter, printed answers and licences are left out');
none(unknown, 'and each has a name that the feedback page knows');
none(pages.flatMap((p) => Object.values(p.hunts).flatMap((h) => ['s', 'x'].filter((k) => h[k].c && !names.has(`hunt-${h.id}/${k}`)).map((k) => h.id + k))), 'so does every hunt, in both versions');
none(pages.filter((p) => !names.has(`${p.id}/page`) || !/^\d{1,2} [A-Z][a-z]+ 20\d\d$/.test(p.checked)).map((p) => [p.id, p.checked]), 'every page can be reported, and says when it was checked');
ok(names.size === rated.length, 'no two things share a name');

const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] }, ssr: { noExternal: [/fumadocs/] }, define: { __OFFLINE__: 'true', __CONSOLE__: 'false' }, resolve: { alias: { '#pages': root + '/src/pages.offline.ts', '#console': root + '/src/console/none.ts' } } });
const { looksPrivate } = await vite.ssrLoadModule('/src/private.ts');
await vite.close();
none(['in tenant 4f0c2a7e-1111-4222-8333-abcdefabcdef', 'ask dana@contoso.com', 'it blocked 10.0.0.4', 'Bearer eyJhbGciOiJSUzI1NiJ9.x', 'key AKIAIOSFODNN7EXAMPLE', 'https://x.blob.core.windows.net/c?sv=1&sig=abc'].filter((t) => !looksPrivate(t).length), 'the form warns about IDs, addresses and keys');
none(['The query has a typo in line 3', 'az 2.94.1 refuses --yes', 'Step 2 failed with 403 on Windows Server 2022'].filter((t) => looksPrivate(t).length), 'and stays quiet otherwise');

// ---------- who may send where ----------
const csp = (f) => fs.readFileSync(`${root}/${f}`, 'utf8').match(/Content-Security-Policy" content="([^"]*)"/)[1].match(/connect-src ([^;]*)/)[1];
if (fs.existsSync(`${root}/dist-web/kill-switches/index.html`)) {
  const goes = site.feedback || "'none'";
  ok(csp('dist-web/kill-switches/index.html') === goes, 'the pages of the playbook may talk to the inbox and to nobody else', csp('dist-web/kill-switches/index.html'));
  if (read('site.config.json').console) none(['dist-ai', 'dist-console'].map((d) => csp(`${d}/index.html`)).filter((c) => !c.startsWith('https://login.microsoftonline.com ') || (site.feedback && c.includes(new URL(site.feedback).host))), 'the console can’t send feedback');
}

// ---------- the inbox ----------
const rows = [], seen = [];
let answer = 204;
const fake = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)).on('end', () => {
  if (q.url.startsWith('/token')) return r.end(JSON.stringify({ access_token: 'T', expires_on: String(Date.now() / 1000 + 9000) }));
  seen.push(q.headers); if (answer === 204) rows.push(JSON.parse(b)); r.writeHead(answer).end();
}); });
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const at = `http://127.0.0.1:${fake.address().port}`, env = { IDENTITY_ENDPOINT: `${at}/token`, IDENTITY_HEADER: 'h', TABLE_URL: at, ALLOWED_ORIGINS: 'https://a.example,https://b.example' };
let now = Date.UTC(2027, 0, 2, 3, 4, 5);
const post = (x, more = {}) => save({ origin: 'https://b.example', type: 'application/json', body: typeof x === 'string' ? x : JSON.stringify(x), ...more }, env, now);
ok((await post({ item: 's1/net', vote: 'up', name: 'x', ip: '1.2.3.4' })) === 204 && Object.keys(rows[0]).sort().join() === 'Item,Kind,PartitionKey,RowKey,Vote', 'it keeps the name of the query and the thumb, and nothing else', rows);
await post({ item: 's1/net', vote: 'down', text: ' a\u001b[31m\u202eb\r\nc ' });
ok(rows[1].Text === 'a [31m b\nc' && rows[1].Kind === 'text', 'text can’t hide anything in a terminal', rows[1]);
ok(seen.every((h) => h.authorization === 'Bearer T' && h['x-ms-version']), 'it writes with the key that Azure gave it');
const before = rows.length, codes = [
  [403, { item: 'a/b', vote: 'up' }, { origin: 'https://evil.example' }], [403, { item: 'a/b', vote: 'up' }, { origin: null }], [415, { item: 'a/b', vote: 'up' }, { type: 'text/plain' }],
  [400, 'no'], [400, 'null'], [400, { item: 'a/b' }], [400, { item: 'a/b', text: '  ' }], [400, { item: '../b', vote: 'up' }], [400, { item: ['a/b'], vote: 'up' }], [400, { item: 'a/b', vote: 'x' }], [400, { item: 'a/b', text: 5 }], [400, { item: 'a/b', text: 'x'.repeat(2001) }], [413, 'x'.repeat(12_001)],
], got = [];
for (const [, x, more] of codes) got.push(await post(x, more));
ok(got.join() === codes.map((c) => c[0]).join() && rows.length === before, 'it refuses other sites and anything that isn’t feedback', got);
now += 60_000;
const many = []; for (let i = 0; i < 61; i++) many.push(await post({ item: 'a/b', vote: 'up' }));
ok(many.filter((c) => c === 204).length === 60 && many[60] === 429, 'sixty messages a minute at most');
now += 60_000;
none((await Promise.all(rated.slice(0, 50).map((x) => post({ item: x.id, vote: 'up' })))).filter((c) => c !== 204), 'it takes the names that the site uses');
now += 60_000; answer = 403;
ok(await post({ item: 'a/b', vote: 'up' }).then(() => false, () => true), 'when the table refuses, nobody is told that it worked');
fake.close();

// ---------- the mail ----------
const mails = [], table = [];
let state, mailSays = 200;
const line = (d, k, v, t, i = 's1/net') => ({ PartitionKey: '2027-01', RowKey: `2027-01-02T0${d}:00:00.000Z-aaaaaaaa`, Item: i, Kind: k, ...(v && { Vote: v }), ...(t && { Text: t }) });
const post2 = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)).on('end', () => {
  if (q.url.startsWith('/token')) return r.end(JSON.stringify({ access_token: 'T', expires_on: String(Date.now() / 1000 + 9000) }));
  if (q.url === '/mail') { if (mailSays === 200) mails.push({ ...JSON.parse(b), id: q.headers['idempotency-key'] }); return r.writeHead(mailSays).end('{}'); }
  if (q.url.includes("RowKey='mailed'")) { if (q.method === 'PUT') { state = JSON.parse(b).Last; return r.writeHead(204).end(); } return state ? r.end(JSON.stringify({ Last: state })) : r.writeHead(404).end(); }
  // like the real one: two rows on a page, and the place to go on from
  const u = new URL(q.url, 'http://x'), [, gt, lt] = u.searchParams.get('$filter').match(/RowKey gt '([^']*)' and RowKey lt '([^']*)'/), hit = table.filter((x) => x.RowKey > gt && x.RowKey < lt), from = Number(u.searchParams.get('NextRowKey') ?? 0);
  r.writeHead(200, hit.length > from + 2 ? { 'x-ms-continuation-NextPartitionKey': 'p', 'x-ms-continuation-NextRowKey': String(from + 2) } : {}).end(JSON.stringify({ value: hit.slice(from, from + 2) }));
}); });
await new Promise((r) => post2.listen(0, '127.0.0.1', r));
const at2 = `http://127.0.0.1:${post2.address().port}`, env2 = { IDENTITY_ENDPOINT: `${at2}/token`, IDENTITY_HEADER: 'h', TABLE_URL: at2, MAIL_KEY: 'k', MAIL_TO: 'me@example.com', MAIL_URL: `${at2}/mail` }, noon = Date.UTC(2027, 0, 2, 9);
table.push(line(1, 'text', 'up', 'A test', 'inbox/setup'), line(2, 'vote', 'up'), line(3, 'vote', 'down', '', 'k5/all'), line(4, 'text', 'down', '<b>one</b>\ntwo', 'k5/all'), line(5, 'vote', 'up'));
ok((await mail({ ...env2, MAIL_KEY: '' }, noon)) === 0 && !mails.length, 'without a key there is no mail');
mailSays = 500;
ok(await mail(env2, noon).then(() => false, () => !state), 'when the mail service fails, nothing counts as sent');
mailSays = 200;
ok((await mail(env2, noon)) === 4 && mails.length === 1 && mails[0].subject === 'Feedback: 1 written, 1 thumbs down, 2 thumbs up' && mails[0].text.includes('  <b>one</b>\n  two') && !mails[0].html && !mails[0].text.includes('A test') && mails[0].to.join() === 'me@example.com', 'one mail holds everything that is new, as plain text', mails);
ok((await mail(env2, noon)) === 0 && mails.length === 1, 'and nothing is mailed twice');
table.push(line(9, 'vote', 'up'));
ok((await mail(env2, noon)) === 0 && (await mail(env2, noon + 120_000)) === 1 && mails[1].id !== mails[0].id, 'the newest minute waits for the next mail');
ok(letter([line(1, 'vote', 'up')]).subject === 'Feedback: 1 thumbs up', 'a subject names only what is there');
post2.close();

// ---------- reading it ----------
const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-')), row = (i, k, v, t, d) => ({ Item: i, Kind: k, ...(v && { Vote: v }), ...(t && { Text: t }), PartitionKey: '2027-01', RowKey: `2027-01-0${d}T10:00:00.000Z-x` });
fs.writeFileSync(`${bin}/rows.json`, JSON.stringify({ items: [row('inbox/setup', 'text', 'up', 'A test', 1), row('s1/net', 'vote', 'up', '', 1), row('k5/all', 'vote', 'down', '', 2), row('k5/all', 'text', 'down', 'old\nline', 2), row('s1/page', 'text', '', 'new', 3)] }));
fs.writeFileSync(`${bin}/az`, `#!/bin/sh\ncase "$1 $2" in "storage account") echo huntinboxabc;; "storage entity") cat ${bin}/rows.json;; *) exit 1;; esac\n`, { mode: 0o755 });
const shown = execFileSync('bash', [`${root}/scripts/inbox.sh`, 'read'], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }).toString();
fs.rmSync(bin, { recursive: true });
ok(/0 {5}1 {2}k5\/all\n {3}1 {5}0 {2}s1\/net/.test(shown) && shown.indexOf('  new') < shown.indexOf('  old\n  line') && /\(2\)/.test(shown) && !shown.includes('A test'), 'reading it shows the thumbs, and the newest words first', shown);
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
