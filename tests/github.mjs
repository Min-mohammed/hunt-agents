// The lines on X5 that switch GitHub Actions off for an organization, and on again.
// They run here in Bash with the real gh, GitHub's command line tool, against a small copy of GitHub's API. No organization is touched.
// The copy is as strict as GitHub's reference allows: it refuses fields it doesn't know, shows a list only while the setting is "selected", and forgets everything at the switch.
// https://docs.github.com/en/rest/actions/permissions
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const has = (p, a) => { try { execFileSync(p, a, { stdio: 'pipe' }); return true; } catch { return false; } };
const page = fs.readFileSync(import.meta.dirname + '/../content/44e-x5.md', 'utf8');
const block = (title) => page.match(new RegExp('^```bash [^\\n]*title="' + title + '[^\\n]*\\n([\\s\\S]*?)^```$', 'm'))?.[1] ?? '';
const OFF = block('Save the setting'), ON = block('Switch Actions on');

console.log('switching GitHub Actions off and on again');
ok(OFF && ON && [OFF, ON].every((t) => t.includes("'<organization>'") && !t.replaceAll("'<organization>'", '').includes('<')), 'both are on the page, and what you fill in stands in quotes');
if (!has('gh', ['--version']) || !has('openssl', ['version'])) { console.log('  SKIPPED: gh or openssl isn’t here, so nothing ran the lines.'); process.exit(bad ? 1 : 0); }

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', home + '/key.pem', '-out', home + '/cert.pem'], { stdio: 'pipe' });

/** What the organization has set, the requests that came, and what GitHub refuses this time */
let org, calls, refuse;
const RULES = { enabled_repositories: (v) => ['all', 'none', 'selected'].includes(v), allowed_actions: (v) => ['all', 'local_only', 'selected'].includes(v), sha_pinning_required: (v) => typeof v === 'boolean' };
const LISTS = { selected_repository_ids: (v) => Array.isArray(v) && v.every(Number.isInteger) }, ALLOWED = { github_owned_allowed: (v) => typeof v === 'boolean', verified_allowed: (v) => typeof v === 'boolean', patterns_allowed: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string') };
const fits = (o, rules, must) => o && Object.entries(o).every(([k, v]) => rules[k]?.(v)) && must.every((k) => k in o);
const server = https.createServer({ key: fs.readFileSync(home + '/key.pem'), cert: fs.readFileSync(home + '/cert.pem') }, async (q, r) => {
  let text = ''; for await (const c of q) text += c;
  const url = new URL(q.url, 'https://localhost'), p = url.pathname.replace('/api/v3/orgs/acme/actions/permissions', ''), what = `${q.method} ${p || '/'}`;
  let body; try { body = text ? JSON.parse(text) : undefined; } catch { body = null; }
  calls.push(what);
  const say = (code, o, head) => { r.writeHead(code, { 'content-type': 'application/json', ...head }); r.end(o === undefined ? '' : JSON.stringify(o)); };
  if (!url.pathname.startsWith('/api/v3/orgs/acme/') || q.headers.authorization !== 'token test') return say(404, { message: 'Not Found' });
  if (what === refuse) return say(403, { message: 'Must have admin rights to Repository.' });
  if (what === 'GET /') return say(200, { enabled_repositories: org.enabled_repositories, ...(org.enabled_repositories === 'selected' && { selected_repositories_url: 'https://api.github.com/x' }), ...(org.enabled_repositories !== 'none' && { allowed_actions: org.allowed_actions, ...(org.allowed_actions === 'selected' && { selected_actions_url: 'https://api.github.com/y' }), ...('sha_pinning_required' in org && { sha_pinning_required: org.sha_pinning_required }) }) });
  if (what === 'PUT /') {
    if (!fits(body, RULES, ['enabled_repositories'])) return say(422, { message: 'Validation Failed' });
    org = { allowed_actions: 'all', ...('sha_pinning_required' in org && { sha_pinning_required: false }), ...body, repos: [], allowed: { github_owned_allowed: false, verified_allowed: false, patterns_allowed: [] } };
    return say(204);
  }
  if (p === '/repositories') {
    if (org.enabled_repositories !== 'selected') return say(409, { message: 'Conflict' });
    if (q.method === 'PUT') { if (!fits(body, LISTS, ['selected_repository_ids'])) return say(422, { message: 'Validation Failed' }); org.repos = body.selected_repository_ids; return say(204); }
    const size = Math.min(Number(url.searchParams.get('per_page') || 30), 100), at = Number(url.searchParams.get('page') || 1);
    return say(200, { total_count: org.repos.length, repositories: org.repos.slice((at - 1) * size, at * size).map((id) => ({ id, name: `r${id}`, full_name: `acme/r${id}` })) }, at * size < org.repos.length ? { link: `<https://${q.headers.host}${url.pathname}?per_page=${size}&page=${at + 1}>; rel="next"` } : {});
  }
  if (p === '/selected-actions') {
    if (org.enabled_repositories === 'none' || org.allowed_actions !== 'selected') return say(409, { message: 'Conflict' });
    if (q.method === 'PUT') { if (!fits(body, ALLOWED, [])) return say(422, { message: 'Validation Failed' }); org.allowed = body; return say(204); }
    return say(200, org.allowed);
  }
  say(404, { message: 'Not Found' });
});
await new Promise((go) => server.listen(0, '127.0.0.1', go));
const env = { PATH: process.env.PATH, HOME: home, GH_CONFIG_DIR: home, GH_HOST: `localhost:${server.address().port}`, GH_ENTERPRISE_TOKEN: 'test', GH_NO_UPDATE_NOTIFIER: '1', SSL_CERT_FILE: home + '/cert.pem', NO_PROXY: 'localhost', no_proxy: 'localhost', LC_ALL: 'C' };
/** Runs the lines the way a person does: pasted into Bash, with the organization filled in. */
const run = (dir, text) => new Promise((done) => {
  calls = []; const c = spawn('bash', ['--noprofile', '--norc'], { cwd: dir, env }); let out = '';
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', () => done(out.trim()));
  c.stdin.end(text.replace('<organization>', 'acme'));
});
const folder = () => fs.mkdtempSync(home + '/run-'), repos = (k) => Array.from({ length: k }, (_, i) => 1000 + i * 7), some = { github_owned_allowed: true, verified_allowed: false, patterns_allowed: ['acme/build@*', "acme/it's fine@v1"] };
const start = (o) => ({ enabled_repositories: 'all', allowed_actions: 'all', sha_pinning_required: false, repos: [], allowed: { github_owned_allowed: false, verified_allowed: false, patterns_allowed: [] }, ...o });
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

for (const [what, set] of Object.entries({
  'everything allowed': {},
  'only the organization’s own actions, pinned to a commit': { allowed_actions: 'local_only', sha_pinning_required: true },
  '230 chosen repositories and chosen actions': { enabled_repositories: 'selected', allowed_actions: 'selected', sha_pinning_required: true, repos: repos(230), allowed: some },
  'chosen repositories, but none on the list': { enabled_repositories: 'selected' },
  'one chosen repository': { enabled_repositories: 'selected', repos: [7] },
  'chosen actions in every repository': { allowed_actions: 'selected', allowed: some },
})) {
  const dir = folder(), was = start(set); org = structuredClone(was); refuse = '';
  const off = await run(dir, OFF), files = fs.readdirSync(dir).sort(), gone = org.enabled_repositories === 'none', saved = files.map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8')).join('|');
  const again = await run(dir, OFF), kept = saved === files.map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8')).join('|') && !calls.some((c) => /GET \/./.test(c));
  const on = await run(dir, ON);
  ok(gone && off.endsWith('\nnone') && again.endsWith('\nnone') && kept && same(org, was) && !/HTTP|gh:/.test(off + again + on) && JSON.parse(on).enabled_repositories === was.enabled_repositories, `${what}: off, once more, and back as it was`, { off, again, on, org, files });
}
{ // an older GitHub Enterprise Server doesn't know the rule about commits
  const dir = folder(), was = start({ allowed_actions: 'local_only' }); delete was.sha_pinning_required; org = structuredClone(was); refuse = '';
  await run(dir, OFF); const gone = org.enabled_repositories === 'none', on = await run(dir, ON);
  ok(gone && same(org, was) && !/HTTP/.test(on), 'a server that knows fewer settings: the same', { on, org });
}
for (const [what, no] of [['the setting can’t be read', 'GET /'], ['the list of repositories can’t be read', 'GET /repositories'], ['the list of actions can’t be read', 'GET /selected-actions']]) {
  const dir = folder(), was = start({ enabled_repositories: 'selected', allowed_actions: 'selected', repos: repos(3), allowed: some }); org = structuredClone(was); refuse = no;
  const said = await run(dir, OFF), left = same(org, was) && !calls.includes('PUT /') && !fs.existsSync(dir + '/actions-before.json') && /HTTP 403/.test(said);
  refuse = ''; await run(dir, OFF); const gone = org.enabled_repositories === 'none'; await run(dir, ON);
  ok(left && gone && same(org, was), `${what}: nothing is switched off, and the next run works`, { said, org });
}
{
  const dir = folder(), was = start({ enabled_repositories: 'selected', repos: repos(3) }); org = structuredClone(was); refuse = 'PUT /';
  const said = await run(dir, OFF);
  ok(same(org, was) && /HTTP 403/.test(said) && said.endsWith('\nselected'), 'GitHub refuses the switch: you see the error, and that it still says "selected"', said);
  refuse = ''; await run(dir, OFF); refuse = 'PUT /'; const back = await run(dir, ON), stopped = calls.join() === 'PUT /' && org.enabled_repositories === 'none' && /HTTP 403/.test(back);
  refuse = ''; await run(dir, ON);
  ok(stopped && same(org, was), 'it refuses the way back: that stops, the files stay, and the next run works', { back, calls, org });
}
server.close(); fs.rmSync(home, { recursive: true, force: true });
console.log(`\n${n} checks, ${bad} failed`);
process.exitCode = bad ? 1 : 0;
