// The scripts for AWS, Google Cloud and Linux servers: the files in shell/.
// They were tested with the real aws and gcloud programs against simulated clouds, which GitHub's build doesn't have. See tests/cloud/README.md.
// So this keeps the tested text from changing unnoticed. Changed one? Run those tests first. Then: node tests/cloud.mjs --tested
import crypto from 'node:crypto';
import fs from 'node:fs';
const root = import.meta.dirname + '/..', LIST = root + '/tests/cloud/tested.json';
const LOOK = ['aws-trace-key', 'gcp-trace-account', 'aws-save-state', 'gcp-save-state', 'aws-replay', 'gcp-replay', 'aws-first-check', 'gcp-first-check', 'linux-first-check'];     // these change nothing, whatever you set
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const files = Object.fromEntries(fs.readdirSync(root + '/shell').sort().map((f) => [f, fs.readFileSync(`${root}/shell/${f}`, 'utf8')]));
const pages = fs.readdirSync(root + '/content').filter((f) => /^(4[56]|[67]\d[a-z]?-(aws|gcp)-(works|first15|tokens|prepare|prove|check)|87-onprem-check)/.test(f)).map((f) => [f, fs.readFileSync(`${root}/content/${f}`, 'utf8')]);
const state = fs.readFileSync(root + '/src/state.ts', 'utf8'), sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const risks = {}, short = {};
for (const [p, text] of pages) for (const m of text.matchAll(/^```bash ([^\n]*)\n([\s\S]*?)^```$/gm)) {
  const file = m[1].match(/file=([\w-]+\.sh)/)?.[1], risk = m[1].match(/risk=(\w+)/)[1];
  if (file) (risks[file] ||= new Set()).add(risk); else short[`${p}: ${m[1].match(/title="([^"]+)"/)[1]}`] = sha(m[2]);
}
console.log('how the scripts are written');
const each = (what, test) => { const wrong = Object.entries(files).filter(([f, t]) => !test(t, f.slice(0, -3))).map(([f]) => f); ok(!wrong.length, what, wrong); };
each('each is one block in brackets, so an error stops all of it and leaves the window open', (t) => t.startsWith('(\n') && t.endsWith('\n)\n'));
each('and stops at the first error', (t, f) => (f === 'linux-first-check' ? /^set -uo pipefail$/m : /^set -euo pipefail$/m).test(t));      // that one goes on, because a file that it may not read is nothing special
each('plain ASCII without tabs, which a terminal would take for a key press', (t) => !/[^\n\x20-\x7e]/.test(t));
each('it only looks, until you change RUN at the top', (t, f) => LOOK.includes(f) ? !/^RUN=/m.test(t) : /^RUN=no /m.test(t.slice(0, 250)));
each('every value to fill in is on the page of values', (t) => [...t.matchAll(/\{\{(\w+)\}\}/g)].every((m) => state.includes(`k: '${m[1]}'`)));
each('each stands on a page, with the right warning on it', (t, f) => risks[f + '.sh'] && LOOK.includes(f) === risks[f + '.sh'].has('readonly'));
each('nothing deletes data', (t) => !/terminate-instances|delete-(bucket|object|secret|snapshot|volume|user|role)(?![-\w])|versions destroy|instances delete|projects delete|buckets delete|storage rm/.test(t));

const now = { files: Object.fromEntries(Object.entries(files).map(([f, t]) => [f, sha(t)])), short };
if (process.argv.includes('--tested')) { fs.writeFileSync(LIST, JSON.stringify({ date: new Date().toISOString().slice(0, 10), ...now }, null, 1) + '\n'); console.log('written'); process.exit(); }
console.log('\nthe tested text');
const was = JSON.parse(fs.readFileSync(LIST, 'utf8'));
for (const k of ['files', 'short']) ok(JSON.stringify(now[k]) === JSON.stringify(was[k]), `${k}: every one is the text that passed on ${was.date}`, Object.keys({ ...now[k], ...was[k] }).filter((x) => now[k][x] !== was[k][x]));
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
