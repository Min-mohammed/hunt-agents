// The page about a key vault that was read, and the answers to "Why?" on the switch boards.
// The scripts ran with Microsoft's own command line against a simulated vault, which GitHub's build doesn't have. See tests/vault/README.md.
// So this keeps the tested text from changing unnoticed. Changed one? Run that test first. Then: node tests/vault.mjs --tested
import crypto from 'node:crypto';
import fs from 'node:fs';
const root = import.meta.dirname + '/..', LIST = root + '/tests/vault/tested.json';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const md = fs.readFileSync(root + '/content/30d-vault.md', 'utf8');
const now = Object.fromEntries([...md.matchAll(/^```azurecli [^\n]*title="([^"]+)"\n([\s\S]*?)^```$/gm)].map((m) => [m[1], crypto.createHash('sha256').update(m[2]).digest('hex')]));
if (process.argv.includes('--tested')) { fs.writeFileSync(LIST, JSON.stringify({ date: new Date().toISOString().slice(0, 10), scripts: now }, null, 1) + '\n'); console.log('written'); process.exit(); }
const was = JSON.parse(fs.readFileSync(LIST, 'utf8'));
ok(JSON.stringify(now) === JSON.stringify(was.scripts), `every script is the text that passed on ${was.date}`, Object.keys({ ...now, ...was.scripts }).filter((k) => now[k] !== was.scripts[k]));
ok(/^RUN=no /m.test(md), 'the one that switches things off starts with a practice run');

// The script on "Check that they're really out", in the same way. Its test: tests/still-open/. Then: node tests/vault.mjs --tested-open
const OPEN = root + '/tests/still-open/tested.json', open = fs.readFileSync(root + '/content/51-prove.md', 'utf8').match(/^```azurecli [^\n]*title="What can this name still do\?"\n([\s\S]*?)^```$/m)?.[1] ?? '', sum = crypto.createHash('sha256').update(open).digest('hex');
if (process.argv.includes('--tested-open')) { fs.writeFileSync(OPEN, JSON.stringify({ date: new Date().toISOString().slice(0, 10), script: sum }, null, 1) + '\n'); console.log('written'); process.exit(); }
ok(sum === JSON.parse(fs.readFileSync(OPEN, 'utf8')).script, 'the script that says what a name can still do is the text that passed');

// The scripts of the page about Data Factory, in the same way. Their test: tests/factory/. Then: node tests/vault.mjs --tested-factory
const FACTORY = root + '/tests/factory/tested.json', fnow = Object.fromEntries([...fs.readFileSync(root + '/content/27a-s22.md', 'utf8').matchAll(/^```azurecli [^\n]*title="([^"]+)"\n([\s\S]*?)^```$/gm)].map((m) => [m[1], crypto.createHash('sha256').update(m[2]).digest('hex')]));
if (process.argv.includes('--tested-factory')) { fs.writeFileSync(FACTORY, JSON.stringify({ date: new Date().toISOString().slice(0, 10), scripts: fnow }, null, 1) + '\n'); console.log('written'); process.exit(); }
ok(JSON.stringify(fnow) === JSON.stringify(JSON.parse(fs.readFileSync(FACTORY, 'utf8')).scripts), 'the scripts for Data Factory are the text that passed');

const { boards, pages } = JSON.parse(fs.readFileSync(root + '/src/gen/site.json', 'utf8')), rows = Object.entries(boards).flatMap(([a, b]) => b.rows.map((r) => ({ a, cols: b.cols, ...r })));
const ends = (r) => r.cols.some((c) => r.v[c][0] === 'stop'), name = (r) => `${r.a}: ${r.id}`;
ok(rows.every((r) => ends(r) !== !!r.w), 'what no switch stops in full has a reason, and only that', rows.filter((r) => ends(r) === !!r.w).map(name));
ok(rows.every((r) => !r.w || (r.w.why.length > 60 && r.w.do && r.w.t && pages.some((p) => r.w.u.split('#')[0] === p.path))), 'each reason says why, what ends it, and leads to a page', rows.filter((r) => r.w).map((r) => r.w.u));
ok(rows.every((r) => r.cols.every((c) => r.v[c][1] && !/\]\(/.test(r.v[c][1]))), 'every switch says what it does to each thing, in words that can be shown as they are');
ok(boards.cloud.rows.find((r) => r.id === 'cp').w.u === '/key-vault-contents', 'the password from a vault leads to the page about vaults');
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
