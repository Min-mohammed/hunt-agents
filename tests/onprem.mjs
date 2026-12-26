// The scripts for your own servers: the files in powershell/ and the short ones on the pages listed in PAGES.
// They were tested on a real Windows Server domain, which GitHub's build doesn't have. So this keeps the tested text from changing unnoticed.
// Changed one? Run it on a test domain first. Then: node tests/onprem.mjs --tested "Windows Server 2022, 10.0.20348"
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const root = import.meta.dirname + '/..', LIST = root + '/tests/onprem-tested.json';
const PAGES = ['41-onprem', '42a-d1', '42b-d2', '42c-d3', '42d-d4', '42e-d5', '42f-d6', '42g-d7', '42h-d8', '42i-d9', '42j-d10', '42k-tier0', '82-onprem-tokens', '83-onprem-prepare', '88-onprem-prove', '44a-x1', '44c-x3', '44d-x4', '30-s21'];
// these can't run on the Windows Server 2022 of the test domain
const ELSEWHERE = { 'New-Snapshot': 'not run, needs VMware PowerCLI', 'Set-NetworkAdapter': 'not run, needs VMware PowerCLI', 'Set-LapsADPasswordExpirationTime': 'ran on Windows Server 2025, which has Windows LAPS', systemctl: 'ran on Ubuntu 26.04' };
// corrected after the last run on Windows. The new part only ran against stand-ins that answer as Windows had answered. The page says so beside the script, and so does
// the README in the download, in these words: "One thing in this script is newer than its last run on Windows: ...". Take a line out when the new text has run there
const LATER = {
  'ad-limit-trusts.ps1': "it stops when $Action holds a word that it doesn't know",
  'ad-tied-keys.ps1': 'when one account refuses the change, it goes on with the others',
  'ca-list-issued.ps1': "it names a certificate that it can't read, and goes on with the rest",
  'ca-stop-signins.ps1': "it looks at each controller for up to 30 seconds instead of 20, and doesn't wait until the policy update has ended",
  'cloud-link-accounts.ps1': 'when a controller refuses to change one account, it still checks the others there',
  'dc-own-password.ps1': 'the advice at the end has one more line',
  'gpo-list-editors.ps1': 'it names a department that is hidden from you, and goes on with the rest',
  'onprem-ready.ps1': 'it asks for an enterprise administrator only where a script needs one',
};
// these change nothing, whatever you set
const LOOK = ['onprem-ready', 'ad-list-admins', 'ad-list-users', 'gpo-list-code', 'gpo-list-editors', 'dc-list-agents', 'ca-list-issued', 'iis-look', 'iis-check-updates', 'ad-save-state', 'ad-replay'];
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

const files = Object.fromEntries(fs.readdirSync(root + '/powershell').filter((f) => f.endsWith('.ps1')).sort().map((f) => [f, fs.readFileSync(`${root}/powershell/${f}`, 'utf8')]));
const steps = {}, risks = {};
for (const p of PAGES) {
  let step = 'top'; const id = p.split('-')[1];
  for (const m of fs.readFileSync(`${root}/content/${p}.md`, 'utf8').matchAll(/^:::step ([\w-]+) |^## ([\w-]+)|^```(powershell|bash)([^\n]*)\n([\s\S]*?)^```$/gm)) {
    if (m[1] || m[2]) { step = (m[1] || m[2]).toLowerCase(); continue; }
    const file = (m[4].match(/file=([\w-]+\.ps1)/) || [])[1], risk = (m[4].match(/risk=(\w+)/) || [])[1];
    if (file) { (risks[file] ||= new Set()).add(risk); continue; }
    if (!risk) continue;      // a few lines out of a script, shown as an example
    let k = `${id}/${step}`; for (let i = 2; steps[k]; i++) k = `${id}/${step}#${i}`;
    steps[k] = { shell: m[3], text: m[5], why: Object.entries(ELSEWHERE).find(([w]) => m[5].includes(w))?.[1] };
  }
}

console.log('how the scripts are written');
const each = (what, test) => { const wrong = Object.entries(files).filter(([f, t]) => !test(t, f.slice(0, -4))).map(([f]) => f); ok(!wrong.length, what, wrong); };
const code = (t) => t.replace(/#.*$/gm, '').replace(/'[^'\n]*'|"[^"\n]*"/g, '');
each('each is one block, so an error stops all of it', (t) => t.startsWith('& {\n') && t.endsWith('\n}\n'));
each('and stops at the first error', (t) => /^\$ErrorActionPreference = 'Stop'$/m.test(t));
each('plain ASCII, which Windows PowerShell 5.1 needs', (t) => !/[^\n\x20-\x7e]/.test(t));
each('no syntax that only PowerShell 7 understands', (t) => !/\?\?|\?\.|\s\?\s[^{]*\s:\s|-AsHashtable|ForEach-Object -Parallel|&&|\|\|/.test(code(t)));
each('it only looks, until you change a setting at the top', (t, f) => LOOK.includes(f) || f === 'ad-own-accounts' || /^\$(Run +(= \$false)|Action +(= 'look')) /m.test(t.slice(0, 900)));
each('the ones that only look have no other setting for it', (t, f) => !LOOK.includes(f) || !/^\$(Run|Action) /m.test(t));
each('nothing is left to fill in that would run by accident', (t) => !/\{\{(?!AD_ADMIN|AD_BREAKGLASS|RESPONDER_IP)/.test(t));
ok(Object.keys(files).every((f) => risks[f]?.size), 'each stands on a page', Object.keys(files).filter((f) => !risks[f]));
ok(LOOK.every((f) => [...(risks[f + '.ps1'] || [])].join() === 'readonly') && Object.entries(risks).every(([f, r]) => LOOK.includes(f.slice(0, -4)) || !r.has('readonly') || f === 'iis-save-evidence.ps1'), 'with the right warning on it', Object.fromEntries(Object.entries(risks).map(([f, r]) => [f, [...r]])));

const now = { files: Object.fromEntries(Object.entries(files).map(([f, t]) => [f, sha(t)])), steps: Object.fromEntries(Object.entries(steps).map(([k, s]) => [k, s.why ? { sha256: sha(s.text), elsewhere: s.why } : { sha256: sha(s.text) }])) };
const at = process.argv.indexOf('--tested');
if (at > 0) { fs.writeFileSync(LIST, JSON.stringify({ on: process.argv[at + 1], date: new Date().toISOString().slice(0, 10), later: LATER, ...now }, null, 1) + '\n'); console.log(`written: ${Object.keys(now.files).length} files, ${Object.keys(now.steps).length} short scripts`); process.exit(); }

console.log('\nthe tested text');
if (!fs.existsSync(LIST)) ok(false, 'tests/onprem-tested.json is missing');
else {
  const was = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  const other = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  ok(!other(now.files, was.files).length, `every file is the one that passed on ${was.on}, on ${was.date}`, other(now.files, was.files));
  ok(!other(LATER, was.later).length && Object.keys(LATER).every((f) => files[f]), `apart from ${Object.keys(LATER).length} small corrections after that, which the list names`, other(LATER, was.later));
  ok(!other(now.steps, was.steps).length, 'and so is every short script on the pages', other(now.steps, was.steps));
}

console.log('\nthe download with all scripts');
const vite = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { scripts, scriptKit } = await vite.ssrLoadModule('/src/lists/scripts.ts');
await vite.close();
const pages = JSON.parse(fs.readFileSync(root + '/src/gen/site.json', 'utf8')).pages.map((p) => JSON.parse(fs.readFileSync(`${root}/src/gen/pages/${p.id}.json`, 'utf8')));
const mine = { AD_ADMIN: 'ir-admin', AD_BREAKGLASS: 'ir-glass', RESPONDER_IP: '10.0.0.5' }, fill = (t, v) => t.replace(/\{\{([A-Z_0-9]+)\}\}/g, (_, k) => v[k] || `<${k}>`);
const kits = [{}, mine].map((v) => scripts(pages, v));
ok(kits.every((k) => k.length === Object.keys(files).length), 'it has every file', kits.map((k) => k.length));
ok(kits.every((k, i) => k.every((f) => f.text === fill(files[f.name], i ? mine : {}))), 'each one is the tested text, with your values in it', kits.map((k, i) => k.filter((f) => f.text !== fill(files[f.name], i ? mine : {})).map((f) => f.name)));
ok(kits[0].some((f) => f.missing.includes('AD_ADMIN')) && !kits[1].some((f) => f.missing.length), 'and it says what isn’t filled in');
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  fs.writeFileSync(dir + '/kit.zip', scriptKit(kits[1]));
  let names = []; try { names = execFileSync('python3', ['-I', '-c', 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2]); print("\\n".join(z.namelist()))', dir + '/kit.zip', dir], { encoding: 'utf8' }).trim().split('\n'); } catch (e) { names = [String(e.message).slice(0, 200)]; }
  ok(names.length === Object.keys(files).length + 1 && names[0] === 'README.txt', 'the .zip opens', names);
  const readme = names[0] === 'README.txt' ? fs.readFileSync(dir + '/README.txt', 'latin1') : '';
  ok(Object.keys(files).every((f) => readme.includes(f)) && !/[^\r\n\x20-\x7e]/.test(readme) && fs.readFileSync(dir + '/ad-list-admins.ps1', 'latin1') === files['ad-list-admins.ps1'].replace(/\n/g, '\r\n'), 'and says what each file is for, with line ends for Windows');
  if (process.env.KEEP) console.log(readme);
  ok(Object.entries(LATER).every(([f, t]) => readme.split('\r\n').some((l) => l.trim().startsWith(f + ' ') && l.endsWith(' ' + t))) && readme.includes('Newer than the last run on Windows') === Object.keys(LATER).length > 0, 'and what is newer than the last run on Windows');
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('\nwhat is newer than the last run on Windows');
{
  const below = [], walk = (x, id) => { if (Array.isArray(x)) x.forEach((b, i) => { if (b?.k === 'code' && b.f) below.push([b.f, id, x[i + 1]?.k === 'call' ? JSON.stringify(x[i + 1]) : '']); walk(b, id); }); else if (x && typeof x === 'object') Object.values(x).forEach((v) => walk(v, id)); };
  pages.forEach((p) => walk(p.blocks, p.id));
  const said = (t) => t.includes('newer than its last run on Windows'), wrong = below.filter(([f, , t]) => said(t) !== f in LATER || (LATER[f] && !t.includes(LATER[f]))).map(([f, id]) => `${id}: ${f}`);
  ok(!wrong.length && below.filter(([, , t]) => said(t)).length >= Object.keys(LATER).length, 'the page says it right below each of these scripts, and below no other', wrong);
  const row = fs.readFileSync(root + '/content/54-limits.md', 'utf8').match(/Each page says so beside its script: ([^|]*?)\. /)?.[1] ?? '';
  const there = [...row.matchAll(/\(#\/([\w-]+)\/[\w-]+\)/g)].map((m) => m[1]).sort(), here = below.filter(([f]) => f in LATER).map(([, id]) => id).sort();
  ok(there.join() === here.join(), 'and the page about the tests links to every one', { there, here });
}

console.log('\nthe commands');
const starts = (p, env) => { try { execFileSync(p, ['-NoProfile', '-c', '1'], { stdio: 'pipe', env }); return true; } catch { return false; } };
const modes = [process.env, { ...process.env, DOTNET_SYSTEM_GLOBALIZATION_INVARIANT: '1' }];
const [pwsh, env] = [process.env.PWSH, 'pwsh'].filter(Boolean).flatMap((p) => modes.map((m) => [p, m])).find(([p, m]) => starts(p, m)) ?? [];
if (!pwsh) console.log('  SKIPPED: PowerShell isn’t here, so nothing read the scripts. Set PWSH to its path.');
else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onprem-'));
  for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), t);
  for (const [k, s] of Object.entries(steps)) if (s.shell === 'powershell' && !s.why) fs.writeFileSync(path.join(dir, k.replace(/[/#]/g, '_') + '.ps1'), s.text);
  fs.writeFileSync(path.join(dir, 'read.txt'), `$known = Get-Content '${root}/tests/windows-commands.json' -Raw | ConvertFrom-Json
foreach ($f in Get-ChildItem '${dir}' -Filter *.ps1) {
    $e = $null; $t = $null; $ast = [Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref] $t, [ref] $e)
    foreach ($x in $e) { "$($f.Name): $($x.Message)" }
    $own = $ast.FindAll({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] }, $true).Name
    foreach ($c in $ast.FindAll({ $args[0] -is [Management.Automation.Language.CommandAst] }, $true)) {
        $name = $c.GetCommandName(); if (-not $name -or $name -in $own) { continue }
        $has = $known.$name; if (-not $has) { "$($f.Name): Windows has no $name"; continue }
        if ($has -eq 'program') { continue }
        foreach ($p in $c.CommandElements | Where-Object { $_ -is [Management.Automation.Language.CommandParameterAst] }) { $w = @($has -split ' ' | Where-Object { $_ -like "$($p.ParameterName)*" }); if (-not $w) { "$($f.Name): $name has no -$($p.ParameterName)" } }
    }
}
'read'`.replace(/\r/g, ''));
  fs.renameSync(path.join(dir, 'read.txt'), path.join(dir, 'read.run')); 
  const said = execFileSync(pwsh, ['-NoProfile', '-Command', fs.readFileSync(path.join(dir, 'read.run'), 'utf8')], { env, encoding: 'utf8' }).trim().split(/\r?\n/);
  fs.rmSync(dir, { recursive: true, force: true });
  ok(said.length === 1 && said[0] === 'read', 'every command and every option exists on Windows Server 2022', said);
}
if (pwsh) {
  console.log('\nthe loops that switch many accounts off and on, with a stand-in for the directory');
  let said = []; try { said = execFileSync(pwsh, ['-NoProfile', '-File', root + '/tests/onprem-loops.ps1', '-Folder', root + '/powershell'], { env, encoding: 'utf8' }).trim().split(/\r?\n/); } catch (e) { said = ['FAIL ' + (e.stdout || e.message)]; }
  for (const l of said) ok(l.startsWith('ok '), l.replace(/^(ok|FAIL) /, ''));
  ok(said.length === 19, 'all nineteen were looked at', said.length);
}
console.log(`\n${n} checks, ${bad} failed`);
process.exitCode = bad ? 1 : 0;
