// The scripts of the K4 page (AI agents, apps, the freeze) and of the K3 and K2 pages, taken from the pages themselves and run on a pretend Microsoft Graph (tests/agents.ps1).
// At the end, scripts of the other Azure and Entra pages: what they say when a command is missing, and whether Windows PowerShell 5.1 can read them.
// Needs PowerShell: set PWSH to its path, or have pwsh on the PATH. Without it, this test is skipped and says so.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const root = import.meta.dirname + '/..';
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const page = fs.readFileSync(root + '/content/34-k4.md', 'utf8');
const users = fs.readFileSync(root + '/content/33-k3.md', 'utf8');
const sessions = fs.readFileSync(root + '/content/32-k2.md', 'utf8');
const script = (title, from = page) => {
  const m = from.match(new RegExp('```powershell risk=\\w+ title="' + title.replace(/[()]/g, '\\$&') + '"\\n([\\s\\S]*?)\\n```'));
  if (!m) throw new Error('not on the page: ' + title);
  return m[1].replaceAll('{{TENANT_ID}}', 'cccccccc-0000-4000-8000-000000000001').replaceAll('{{BREAKGLASS_1}}', '99999999-0000-4000-8000-000000000001').replaceAll('{{BREAKGLASS_2}}', '99999999-0000-4000-8000-000000000002').replaceAll('{{RESPONDER_ID}}', '40000000-0000-4000-8000-000000000001');
};
const S = {
  list: script('List every AI agent, its owners and its blueprint'), off: script('Switch off every agent, except the ones you keep'),
  block: script('Refuse every agent in the tenant (beta, needs the agent licence)'), unblock: script('Turn the agent policies off, keep them for the record'), on: script("Switch on the agents you've checked"),
};
const K = {
  save: script("Enabled applications that Microsoft doesn't own"), consent: script('Stop registrations, user consent and invitations'), creds: script('Block new secrets on apps and new credentials on service principals (beta)'),
  disable: script('Disable every listed application except the ones you keep'), tools: script('Disable the Microsoft command-line clients in this tenant'), back: script("Bring back the apps you've checked"), failedApps: script("Apps whose last answer wasn't a success"), restore: script('Restore consent, registration and invitation settings'), restoreCreds: script('Restore the credential settings (beta)'),
  failedUsers: script("Accounts whose last answer wasn't a success", users), saveUsers: script('Save the accounts that are enabled now', users), disableUsers: script('Disable all accounts except the allow list', users), backUsers: script('Enable accounts again from the saved list, one group at a time', users),
  signOut: script('Revoke sessions for every user, administrators first', sessions),
};
ok(Object.values(S).every((s) => s.startsWith('& {\n') && s.endsWith('\n}') && !/[^\x00-\x7f]/.test(s)), 'each script is one block, so an error stops all of it, and plain ASCII');
ok(!/\?\?|\?\.|\s\?\s[^{]*\s:\s|-AsHashtable|-Parallel|&&|\|\|/.test(Object.values(S).join('\n').replace(/#.*$/gm, '').replace(/'[^'\n]*'|"[^"\n]*"/g, '')), 'no syntax that only PowerShell 7 understands');

// Every PowerShell script on the Azure and Entra pages. The pages for Windows servers are tested on Windows (tests/onprem.mjs)
const blocks = fs.readdirSync(root + '/content').filter((f) => /^(04-|1[1-9]-s|2[0-7]-s|29-s|3[1-9]-k|40-k|50-|50a-|50b-|51-|53-)/.test(f)).flatMap((f) => {
  const text = fs.readFileSync(`${root}/content/${f}`, 'utf8');
  return [...text.matchAll(/```powershell risk=\w+ title="(.*?)"\n([\s\S]*?)\n```/g)].map((m) => ({ page: f, title: m[1], text: m[2], says7: /PowerShell 7/.test(text.slice(0, m.index).split(/\n#### |\n```\n/).pop()) }));
});
ok(blocks.length > 90, 'the scripts of the Azure and Entra pages are found', blocks.length);
const only7 = blocks.filter((b) => !b.says7 && /-AsHashtable|-SkipHttpErrorCheck|-Parallel\b|Join-String|Get-Error\b|ConvertFrom-Json[^|\n]*-Depth/.test(b.text));
ok(!only7.length, 'no option that only PowerShell 7 has, unless the page says so right before the script', only7.map((b) => `${b.page}: ${b.title}`));
const untyped = blocks.filter((b) => b.text.split('\n').some((l) => /Export-Csv/.test(l) && !/-NoTypeInformation/.test(l)));
ok(!untyped.length, 'every Export-Csv leaves out the type line that 5.1 writes', untyped.map((b) => `${b.page}: ${b.title}`));
// Microsoft's Graph commands are functions of a module, and those don't see the $ErrorActionPreference of a script
const soft = blocks.filter((b) => !/^04-/.test(b.page) && b.text.includes("$ErrorActionPreference = 'Stop'")).flatMap((b) => [...b.text.matchAll(/\bGet-Mg(?!Context)\w+[^|\n]*/g)].filter((m) => !/-ErrorAction Stop/.test(m[0])).map((m) => `${b.page}: ${m[0]}`));
ok(!soft.length, 'a script that must stop at a failed read says so at every read from Graph', soft);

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
      t += `${before}\n$Calls.Clear(); $err = ''; $text = try { (. '${dir}/s${i}.ps1' *>&1 | Out-String -Width 300) } catch { $err = "$_" }; $global:Refuse = ''\n$out += [pscustomobject]@{ name = '${name}'; text = "$text"; error = $err; world = (Look); apps = (($Apps + $People | ForEach-Object { "$($_.displayName)$($_.userPrincipalName)=$([int] $_.accountEnabled)" }) -join '|'); auth = $AuthPolicy; appPolicy = ($AppPolicy | ConvertTo-Json -Depth 9 | ConvertFrom-Json); files = @{ apps = $(if (Test-Path apps-enabled-before.csv) { Get-Content apps-enabled-before.csv -Raw } else { '' }); users = $(if (Test-Path users-enabled-before.csv) { Get-Content users-enabled-before.csv -Raw } else { '' }); auth = $(if (Test-Path authorization-policy-before.json) { Get-Content authorization-policy-before.json -Raw } else { '' }); creds = $(if (Test-Path app-management-policy-before.json) { Get-Content app-management-policy-before.json -Raw } else { '' }) }; calls = @($Calls | ForEach-Object { $_ }); policies = @(($Policies | ConvertTo-Json -Depth 20 | ConvertFrom-Json)); csv = @(if (Test-Path agents-before.csv) { Import-Csv agents-before.csv }) }\n`;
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
  // Scenario 12: the lists that people change by hand
  const edited = (() => { try { return execFileSync(pwsh, ['-NoProfile', '-NonInteractive', '-File', root + '/tests/edited-lists.ps1', root + '/content/22-s12.md'], { stdio: 'pipe', env }).toString(); } catch (e) { return `FAIL ${e.stdout}${e.stderr}`; } })();
  ok((edited.match(/^PASS/gm) ?? []).length === 14 && !/FAIL/.test(edited), 'scenario 12: a changed list of administrators is read, also after Excel saved it with semicolons, and a list that nobody can read changes nothing', edited.replace(/^PASS.*\n/gm, ''));
  // Pasted into a window there is no try around a script, and a missing file then ends only one line. So these run on their own
  const alone = (text, files = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alone-'));
    for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(dir, k), v);
    fs.writeFileSync(path.join(dir, 's.ps1'), 'function Get-MgRoleManagementDirectoryRoleAssignment { }\nfunction Invoke-MgGraphRequest { "SENT" | Add-Content sent.txt }\n' + text);
    let said = '';
    try { said = execFileSync(pwsh, ['-NoProfile', '-Command', `Set-Location '${dir}'; . ./s.ps1 *>&1 | Out-String`], { stdio: 'pipe', env }).toString(); } catch (e) { said = `${e.stdout}${e.stderr}`; }
    const sent = fs.existsSync(path.join(dir, 'sent.txt'));
    fs.rmSync(dir, { recursive: true, force: true });
    return { said, sent };
  };
  const noList = [alone(K.disableUsers), alone(K.disable, { 'keep-apps.txt': '' })];
  ok(noList.every((r) => !r.sent && !/0 FAILED/.test(r.said) && /before\.csv/.test(r.said)), 'K3 and K4: without the saved list nothing is sent, and no line says 0 FAILED', noList);
  // A window without the modules: each of these used to go on, and to report or save something it had never read
  const bare = (page, title) => {
    const b = blocks.find((x) => x.page.startsWith(page) && x.title === title);
    if (!b) throw new Error('not on the page: ' + title);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bare-'));
    fs.writeFileSync(path.join(dir, 's.ps1'), b.text);
    let said = '';
    // Some machines have Microsoft's modules, GitHub's among them. There a command exists and asks for a sign-in instead. So this window only gets the modules that come with PowerShell
    try { said = execFileSync(pwsh, ['-NoProfile', '-Command', `$env:PSModulePath = Join-Path $PSHOME 'Modules'; Set-Location '${dir}'; . ./s.ps1 *>&1 | Out-String -Width 300`], { stdio: 'pipe', env }).toString(); } catch (e) { said = `${e.stdout}${e.stderr}`; }
    const left = fs.readdirSync(dir).filter((f) => f !== 's.ps1');
    fs.rmSync(dir, { recursive: true, force: true });
    // PowerShell 7 shows the failing line of the script in its error. Only what the script itself says counts
    const claims = said.replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => !/^\s*(\d+ )?\s*\|/.test(l) && /\b(\d+ (of \d+ )?(enabled|applications|signed|federated|found|changes|addresses|app|external|owners|roles|members)\b|0 FAILED|None found|No registered|no app consents|Not changed)/.test(l));
    // PowerShell breaks a long error line where its window ends, and that is at 80 characters on some machines. So whether the script stopped is read from the text without those breaks
    const flat = said.replace(/\x1b\[[0-9;]*m/g, '').replace(/\n\s*\|/g, '').replace(/\s+/g, ' ');
    return { title, claims, left, stopped: /not recognized|missing|could not|Could not/.test(flat), said };
  };
  const quiet = [['32-', 'Revoke sessions for every user, administrators first'], ['33-', 'Save the accounts that are enabled now'], ['34-', "Enabled applications that Microsoft doesn't own"], ['39-', 'Disable every external user that was enabled'],
    ['12-', 'Remove the owners, so that nobody can turn it back on'], ['13-', 'Save app permissions and delegated permissions'], ['19-', 'List every app secret and certificate created since a date'], ['19-', 'List every federated credential on your app registrations'],
    ['21-', "Save the user's sign-in methods and devices"], ['21-', 'Remove app consents the user gave'], ['22-', 'List the apps that can hand out roles or permissions'], ['50a-', 'Add an address to the list, and keep the ones that are there'], ['50a-', 'Create it in report-only mode'],
    ['50b-', 'Who has an Intune role, and what changed'], ['50b-', 'Members of every Exchange Online and Purview role group'], ['50b-', 'SharePoint and OneDrive: no Anyone links, and guests expire'], ['50b-', 'Teams: only the organizations you name, and no private accounts']].map(([p, t]) => bare(p, t));
  const loud = quiet.filter((r) => r.claims.length || r.left.length || !r.stopped);
  ok(!loud.length, `${quiet.length} scripts, each in a window without the modules, claim nothing and leave no file`, loud);
  const P = (x) => `aaaaaaaa-0000-4000-8000-00000000000${x}`, refuse = (x) => `$global:Refuse = '${x}'`;
  // Settings a tenant can have before the freeze: exemptions and report mode, or a policy that was never filled in
  const exempt = `$global:AppPolicy = @{ isEnabled = $true; applicationRestrictions = @{ passwordCredentials = @(); keyCredentials = @(@{ restrictionType = 'asymmetricKeyLifetime'; state = 'audit'; maxLifetime = 'P180D' }) }; servicePrincipalRestrictions = @{ credentials = @{
    credentialAddition = @{ state = 'audit'; restrictForServicePrincipalsCreatedAfterDateTime = '2026-07-01T00:00:00Z'; excludePasswordCredentials = $true; excludeKeyCredentials = $true; excludeSaml = $true; excludeActors = @{ customSecurityAttributes = @(@{ id = 'Set_Name'; value = 'robot' }) } }
    foreignServicePrincipalCredentialAddition = @{ state = 'enabled'; restrictForServicePrincipalsCreatedAfterDateTime = '2026-07-01T00:00:00Z'; excludeActors = @{ customSecurityAttributes = @(@{ id = 'Set_Name'; value = 'robot' }) } } } } }`;
  const empty = '$global:AppPolicy = @{ isEnabled = $true; applicationRestrictions = $null; servicePrincipalRestrictions = $null }';
  const [apps, freeze, denied, people, out, special, bareTenant] = await Promise.all([
    stage([['broken', K.save, {}, refuse('page 2')], ['save', K.save], ['nokeep', K.disable], ['typo', K.disable, { 'keep-apps.txt': 'SIEM\n' }], ['disable', K.disable, { 'keep-apps.txt': ` ${P(1)} \r\n\r\n` }, refuse('30000000-0000-4000-8000-000000000003')], ['which', K.failedApps], ['again', K.save],
      ['wrongback', K.back, { 'cleared-apps.txt': 'Payroll\n' }], ['back', K.back, { 'cleared-apps.txt': `${P(2)} \n` }], ['tools', K.tools, {}, refuse('1950a258')]]),
    stage([['consent', K.consent], ['creds', K.creds], ['consent2', K.consent], ['creds2', K.creds], ['restore', K.restore], ['restoreCreds', K.restoreCreds]]),
    stage([['nosave', K.consent, {}, refuse('policies/authorizationPolicy')], ['norole', K.consent, { 'authorization-policy-before.json': null }, refuse('role')], ['nocreds', K.creds, {}, refuse('defaultAppManagementPolicy')]]),
    stage([['broken', K.saveUsers, {}, refuse('page 2')], ['save', K.saveUsers], ['disable', K.disableUsers, {}, refuse('40000000-0000-4000-8000-000000000002')], ['which', K.failedUsers], ['again', K.saveUsers], ['wrongback', K.backUsers, { 'ring-1.txt': 'nobody@example.com\n' }], ['back', K.backUsers, { 'ring-1.txt': 'user3@example.com \n' }]]),
    stage([['broken', K.signOut, {}, refuse('page 2')], ['refused', K.signOut, {}, refuse('40000000-0000-4000-8000-000000000002')], ['all', K.signOut], ['norolelist', K.signOut, {}, refuse('role list')], ['saveusers', K.saveUsers], ['off', K.disableUsers, {}, refuse('role list')]]),
    stage([['creds', K.creds, {}, exempt], ['restoreCreds', K.restoreCreds]]),
    stage([['creds', K.creds, {}, empty], ['restoreCreds', K.restoreCreds]]),
  ]);
  ok(apps.broken.error && !apps.broken.files.apps, 'if the list of apps breaks off halfway, no list is saved', apps.broken);
  ok(!apps.save.error && /SIEM/.test(apps.save.files.apps) && /Vendor/.test(apps.save.files.apps) && !/Exchange|Robot|Asleep/.test(apps.save.files.apps), 'the list of apps holds what is on and not Microsoft\u2019s', apps.save);
  ok(!/template|Help desk|Invoices/.test(apps.save.files.apps) && apps.disable.world === apps.first, 'agents and blueprints are not in it, so step 3 leaves them to step 4', [apps.save.files.apps, apps.disable.world]);
  ok(!apps.nokeep.writes.length && /keep-apps\.txt/.test(apps.nokeep.error + apps.nokeep.text), 'without a keep file no app goes off', apps.nokeep);
  ok(/Not in apps-enabled-before\.csv.*SIEM/.test(apps.typo.error) && !apps.typo.writes.length, 'a line in the keep file that fits no app stops everything', apps.typo);
  ok(/SIEM=1/.test(apps.disable.apps) && /Payroll=0/.test(apps.disable.apps), 'a space after an ID still keeps the app', apps.disable.apps);
  ok(/Vendor=1/.test(apps.disable.apps) && /1 of 2 switched off\. 1 FAILED/.test(apps.disable.text), 'an app that Graph refuses is counted as failed', apps.disable.text);
  ok(/403 .*Vendor/.test(apps.which.text) && !/Payroll/.test(apps.which.text) && /403 .*user2@example\.com/.test(people.which.text) && !/user3/.test(people.which.text), 'the check after it names what is still on', [apps.which, people.which]);
  ok(/exists already/.test(apps.again.error) && apps.again.files.apps === apps.save.files.apps, 'a second list of apps does not overwrite the first', apps.again);
  ok(/Payroll/.test(apps.wrongback.error) && !apps.wrongback.writes.length && /Payroll=1/.test(apps.back.apps) && /1 of 1 switched on\. 0 FAILED/.test(apps.back.text), 'a checked app comes back, and a line that fits nothing is named', [apps.wrongback, apps.back]);
  ok(/disabled Azure CLI/.test(apps.tools.text) && /FAILED Azure PowerShell/.test(apps.tools.text) && !/disabled Azure PowerShell/.test(apps.tools.text) && /disabled Graph Explorer/.test(apps.tools.text), 'a command-line client that stays on is not called disabled', apps.tools.text);
  ok(freeze.consent.auth.allowInvitesFrom === 'none' && freeze.creds.appPolicy.servicePrincipalRestrictions.credentials.credentialAddition.state === 'enabled', 'the freeze changes both policies', [freeze.consent, freeze.creds]);
  ok(/exists already/.test(freeze.consent2.error) && /exists already/.test(freeze.creds2.error) && freeze.creds2.files.auth === freeze.consent.files.auth && freeze.creds2.files.creds === freeze.creds.files.creds, 'a second freeze does not overwrite the saved settings', [freeze.consent2, freeze.creds2]);
  const back = freeze.restoreCreds.appPolicy;
  ok(!freeze.restore.error && !freeze.restoreCreds.error && freeze.restore.auth.allowInvitesFrom === 'everyone' && freeze.restore.auth.defaultUserRolePermissions.permissionGrantPoliciesAssigned.length === 1 && !back.applicationRestrictions.passwordCredentials.length, 'the way back restores consent, invitations and app secrets', freeze.restore);
  ok(back.servicePrincipalRestrictions.credentials.credentialAddition.state === 'disabled' && back.servicePrincipalRestrictions.credentials.foreignServicePrincipalCredentialAddition.state === 'enabled', 'and lifts the block that was not there before, but not the one that was', back);
  const held = special.creds.appPolicy.servicePrincipalRestrictions.credentials, given = special.restoreCreds.appPolicy;
  ok(Object.values(held).every((r) => r.state === 'enabled' && !r.restrictForServicePrincipalsCreatedAfterDateTime && !r.excludePasswordCredentials && !r.excludeKeyCredentials && !r.excludeSaml && !r.excludeActors.customSecurityAttributes.length), 'the freeze also ends the exemptions that a tenant had', held);
  ok(/"credentialAddition"/.test(special.creds.text) && special.creds.calls.at(-1).method === 'GET', 'and shows the policy as it is after the freeze', special.creds.text);
  const first = given.servicePrincipalRestrictions.credentials;
  ok(!special.restoreCreds.error && first.credentialAddition.state === 'audit' && given.applicationRestrictions.keyCredentials[0].state === 'audit' && first.credentialAddition.excludePasswordCredentials && first.credentialAddition.restrictForServicePrincipalsCreatedAfterDateTime && first.foreignServicePrincipalCredentialAddition.excludeActors.customSecurityAttributes.length === 1 && !/unknownFutureValue/.test(special.creds.files.creds + special.restoreCreds.text), 'the way back restores report mode and the exemptions, without the file of the other freeze', [special.restoreCreds, special.creds.files.creds]);
  ok(!bareTenant.restoreCreds.error && !bareTenant.restoreCreds.appPolicy.applicationRestrictions.passwordCredentials.length && bareTenant.restoreCreds.appPolicy.servicePrincipalRestrictions.credentials.credentialAddition.state === 'disabled', 'and lifts the block on app secrets when the saved policy had no such list', bareTenant.restoreCreds);
  ok(denied.nosave.error && !denied.nosave.writes.length && denied.nosave.auth.allowInvitesFrom === 'everyone' && denied.nocreds.error && !denied.nocreds.writes.length, 'nothing is frozen when the settings cannot be saved', denied);
  ok(/privileges/.test(denied.norole.error) && !/frozen/i.test(denied.norole.text), 'a refused freeze is not called a success', denied.norole);
  ok(people.broken.error && !people.broken.files.users && !people.save.error && !/user4/.test(people.save.files.users), 'K3: only a complete list of users is saved', [people.broken, people.save]);
  ok(/user1@example\.com=1\|user2@example\.com=1\|user3@example\.com=0/.test(people.disable.apps) && /0 of 1 switched off\. 1 FAILED/.test(people.disable.text) && /1 of 1 switched off\. 0 FAILED/.test(people.disable.text), 'K3: you stay on, and an administrator that Graph refuses is counted as failed', [people.disable.apps, people.disable.text]);
  ok(/exists already/.test(people.again.error) && people.again.files.users === people.save.files.users, 'K3: a second list does not overwrite the first', people.again);
  ok(/nobody@example/.test(people.wrongback.error) && /user3@example\.com=1\|user4@example\.com=0/.test(people.back.apps), 'K3: a cleared user comes back, and a name that fits nobody is shown', [people.wrongback, people.back]);
  ok(out.broken.error && !out.broken.writes.length && !/0 FAILED/.test(out.broken.text), 'K2: if the list of users breaks off halfway, it stops and says so', out.broken);
  ok([out.norolelist, out.off].every((r) => /list of administrators could not be read/.test(r.text) && /0 of 0 /.test(r.text)) && /3 of 3 signed out\. 0 FAILED/.test(out.norolelist.text) && /2 of 2 switched off\. 0 FAILED/.test(out.off.text), 'K2 and K3: a list of administrators that breaks off is reported, and everybody is still handled', [out.norolelist.text, out.off.text]);
  ok(/0 of 1 signed out\. 1 FAILED/.test(out.refused.text) && /2 of 2 signed out\. 0 FAILED/.test(out.refused.text) && /1 of 1 signed out\. 0 FAILED/.test(out.all.text), 'K2: an administrator that Graph refuses is counted as failed', [out.refused.text, out.all.text]);
}
console.log(`\n${n} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
