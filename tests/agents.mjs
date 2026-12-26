// The scripts for AI agents on the K4 page, taken from the page itself and run on a pretend Microsoft Graph (tests/agents.ps1).
// Needs PowerShell: set PWSH to its path, or have pwsh on the PATH. Without it, this test is skipped and says so.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const root = import.meta.dirname + '/..';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const page = fs.readFileSync(root + '/content/34-k4.md', 'utf8');
const script = (title) => {
  const m = page.match(new RegExp('```powershell risk=\\w+ title="' + title.replace(/[()]/g, '\\$&') + '"\\n([\\s\\S]*?)\\n```'));
  if (!m) throw new Error('not on the page: ' + title);
  return m[1].replaceAll('{{TENANT_ID}}', 'cccccccc-0000-4000-8000-000000000001').replaceAll('{{BREAKGLASS_1}}', '99999999-0000-4000-8000-000000000001').replaceAll('{{BREAKGLASS_2}}', '99999999-0000-4000-8000-000000000002');
};
const S = {
  list: script('List every AI agent, its owners and its blueprint'), off: script('Switch off every agent, except the ones you keep'),
  block: script('Refuse every agent in the tenant (beta, needs the agent licence)'), unblock: script('Turn the agent policies off, keep them for the record'), on: script("Switch on the agents you've checked"),
};
ok(Object.values(S).every((s) => s.startsWith('& {\n') && s.endsWith('\n}') && !/[^\x00-\x7f]/.test(s)), 'each script is one block, so an error stops all of it, and plain ASCII');
ok(!/\?\?|\?\.|\s\?\s[^{]*\s:\s|-AsHashtable|-Parallel|&&|\|\|/.test(Object.values(S).join('\n').replace(/#.*$/gm, '').replace(/'[^'\n]*'|"[^"\n]*"/g, '')), 'no syntax that only PowerShell 7 understands');

const starts = (p, env) => { try { execFileSync(p, ['-NoProfile', '-c', '1'], { stdio: 'pipe', env }); return true; } catch { return false; } };
const modes = [process.env, { ...process.env, DOTNET_SYSTEM_GLOBALIZATION_INVARIANT: '1' }];
const [pwsh, env] = [process.env.PWSH, 'pwsh'].filter(Boolean).flatMap((p) => modes.map((m) => [p, m])).find(([p, m]) => starts(p, m)) ?? [];
if (!pwsh) console.log('\nSKIPPED: PowerShell isn’t here, so the scripts themselves were not run. Set PWSH to its path.');
else {
  const run = '$Run = $true', real = (s) => { if (!s.includes('$Run = $false ')) throw new Error('no $Run line'); return s.replace('$Run = $false ', run + '  '); };
  const A = (x) => `20000000-0000-4000-8000-00000000000${x}`, B = (x) => `bbbbbbbb-0000-4000-8000-00000000000${x}`;
  // each step: name, script, files to write first, and lines of PowerShell to run before it
  const stage = async (steps) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-'));
    let t = `$ErrorActionPreference = 'Continue'\n. '${root}/tests/agents.ps1'\nSet-Location '${dir}'\n$out = @()\nfunction Look { ($Objects | Sort-Object id | ForEach-Object { "$($_.displayName)=$([int] $_.accountEnabled)" }) -join '|' }\n$first = Look\n`;
    steps.forEach(([name, s, files = {}, before = ''], i) => {
      fs.writeFileSync(path.join(dir, `s${i}.ps1`), s);
      for (const [k, v] of Object.entries(files)) t += v === null ? `Remove-Item '${k}' -ErrorAction Ignore\n` : `[IO.File]::WriteAllText('${dir}/${k}', '${v.replace(/'/g, "''")}')\n`;
      t += `${before}\n$Calls.Clear(); $err = ''; $text = try { (& '${dir}/s${i}.ps1' *>&1 | Out-String -Width 300) } catch { $err = "$_" }; $global:Refuse = ''\n$out += [pscustomobject]@{ name = '${name}'; text = "$text"; error = $err; world = (Look); calls = @($Calls | ForEach-Object { $_ }); policies = @(($Policies | ConvertTo-Json -Depth 20 | ConvertFrom-Json)); csv = @(if (Test-Path agents-before.csv) { Import-Csv agents-before.csv }) }\n`;
    });
    fs.writeFileSync(path.join(dir, 'test.ps1'), t + `ConvertTo-Json -InputObject @{ first = $first; steps = $out } -Depth 20 | Set-Content out.json\n`);
    if (process.env.KEEP) console.log('   ', dir);
    await new Promise((done, no) => execFile(pwsh, ['-NoProfile', '-File', path.join(dir, 'test.ps1')], { env, timeout: 90_000 }, (e, so, se) => (e ? no(new Error(so + se)) : done())));
    const r = JSON.parse(fs.readFileSync(path.join(dir, 'out.json'), 'utf8').replace(/^\ufeff/, ''));
    if (!process.env.KEEP) fs.rmSync(dir, { recursive: true, force: true });
    return { first: r.first, ...Object.fromEntries(r.steps.map((s) => [s.name, { ...s, writes: s.calls.filter((c) => c.method !== 'GET') }])) };
  };
  const state = (w) => Object.fromEntries(w.split('|').map((x) => x.split('=')));
  const [main, blue, none, trouble] = await Promise.all([
    stage([['list', S.list], ['again', S.list], ['nokeep', real(S.off)], ['typo', real(S.off), { 'keep-agents.txt': `${A(1)}\nHelp desk, Oslo\n` }], ['look', S.off, { 'keep-agents.txt': `  ${A(1)}  \r\n\r\n` }], ['off', real(S.off)], ['twice', real(S.off)],
      ['block', S.block], ['unblock', S.unblock], ['wrongback', S.on, { 'cleared-agents.txt': `${A(3)}\n${B(2)}\n` }], ['on', S.on, { 'cleared-agents.txt': `${A(3)}\n${A(4)}\n` }]]),
    stage([['list', S.list], ['off', real(S.off), { 'keep-agents.txt': B(1) }]]),
    stage([['list', S.list], ['off', real(S.off), { 'keep-agents.txt': '' }], ['relist', S.list, { 'agents-before.csv': null }], ['offagain', real(S.off)]]),
    stage([['refusedlist', S.list, {}, "$global:Refuse = 'skiptoken=2'"], ['list', S.list], ['off', real(S.off), { 'keep-agents.txt': '' }, `$global:Refuse = '${A(3)}'`]]),
  ]);
  const row = (id) => main.list.csv.find((x) => x.Id === id);
  ok(!main.list.error && main.list.csv.length === 8 && /5 agents and 3 blueprints/.test(main.list.text), 'the list has every agent and blueprint, over several pages', [main.list.error, main.list.text]);
  ok(row(A(1)).Owners === "Dana Reyes; Sam O'Neil" && row(A(2)).Owners === '' && row(A(2)).Name === 'Help desk, K\u00f6ln' && row(A(1)).Blueprint === B(1) && row(A(4)).Enabled === 'False', 'with owners, blueprint, state and the right letters', main.list.csv);
  ok(/exists already/.test(main.again.error) && !main.again.calls.length, 'a second list does not overwrite the first');
  ok(/keep-agents\.txt/.test(main.nokeep.error) && !main.nokeep.writes.length, 'without a keep file nothing happens', main.nokeep.error);
  ok(/Not in agents-before\.csv.*Help desk, Oslo/.test(main.typo.error) && !main.typo.writes.length, 'a line that fits nothing stops everything', main.typo);
  ok(!main.look.writes.length && main.look.world === main.first && /would switch off agent Invoices/.test(main.look.text) && !/Oslo\r?\n/.test(main.look.text.split('Kept')[0]), 'the practice run changes nothing', main.look);
  let w = state(main.off.world);
  ok(w['Help desk, Oslo'] === '1' && w['Help desk template'] === '1' && w['Help desk, K\u00f6ln'] === '0' && w.Invoices === '0' && w.Travel === '0' && w['Vendor template'] === '0', 'one agent stays on, with its blueprint. The rest goes off', main.off);
  ok(main.off.writes.length === 4 && !main.off.writes.some((c) => /0004|10000000-0000-4000-8000-000000000003/.test(c.uri)), 'what was off already is left alone', main.off.writes);
  ok(!main.twice.error && main.twice.world === main.off.world, 'a second run changes nothing more');
  const made = main.block.policies.filter((p) => /^IR-04 /.test(p.displayName));
  ok(!main.block.error && made.length === 3 && made.every((p) => p.state === 'enabled' && p.grantControls.builtInControls.join() === 'block'), 'three policies that block', [main.block.error, made]);
  ok(made[0].conditions.clientApplications.includeAgentIdServicePrincipals.join() === 'All' && made[1].conditions.users.includeUsers.join() === 'AllAgentIdUsers' && made[2].conditions.applications.includeApplications.join() === 'AllAgentIdResources' && made[2].conditions.users.excludeUsers.length === 2, 'for agents, agents with a user account, and people who sign in to agents', made);
  ok(!made.some((p) => JSON.stringify(p).includes('System.Collections')) , 'nothing was cut off while writing them');
  ok(!main.unblock.error && main.unblock.policies.filter((p) => p.state === 'disabled').length === 3 && main.unblock.policies.filter((p) => !/^IR-04 /.test(p.displayName)).every((p) => p.state === 'enabled'), 'the way back turns off these three and no other policy', main.unblock.policies);
  ok(/No agent in agents-before\.csv has this Id/.test(main.wrongback.error) && !main.wrongback.writes.length, 'the way back wants agents, not blueprints', main.wrongback.error);
  w = state(main.on.world);
  ok(!main.on.error && w.Invoices === '1' && w['Vendor template'] === '1' && w.Travel === '0' && w.Retired === '0' && w['Help desk, K\u00f6ln'] === '0' && w['Old template'] === '0', 'a checked agent comes back with its blueprint, and nothing else does', main.on);
  ok(/agentIdentityBlueprintPrincipal$/.test(main.on.writes[0].uri), 'the blueprint first', main.on.writes);
  w = state(blue.off.world);
  ok(w['Help desk, Oslo'] === '1' && w['Help desk, K\u00f6ln'] === '1' && w['Help desk template'] === '1' && w.Invoices === '0' && w['Vendor template'] === '0', 'a blueprint value keeps every agent made from it', blue.off);
  ok(!/=1/.test(none.off.world) && /^0 of 8 listed/m.test(none.offagain.text) && !none.offagain.writes.length, 'an empty keep file switches off everything, and a new list then has nothing left to do', [none.off.world, none.offagain]);
  ok(/TooManyRequests/.test(trouble.refusedlist.error) && !trouble.refusedlist.csv.length, 'if the list breaks off halfway, no list is saved', trouble.refusedlist);
  w = state(trouble.off.world);
  ok(/FAILED agent Invoices/.test(trouble.off.text) && w.Invoices === '1' && w.Travel === '0' && w['Vendor template'] === '0', 'one refusal is shown, and the others still go off', trouble.off);
}
console.log(`\n${n} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
