// Containment from a list: reading lists, writing the scripts, and running them on a pretend tenant (tests/tenant.ps1).
// The last part needs PowerShell 7: set PWSH to its path, or have pwsh on the PATH. Without it, that part is skipped and says so.
import { createServer } from 'vite';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const root = import.meta.dirname + '/..';
const v = await createServer({ configFile: false, root, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const L = await v.ssrLoadModule('/src/lists/lists.ts');
await v.close();
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, info === undefined ? '' : JSON.stringify(info).slice(0, 900)); } else console.log('  ok  ', t); };
const show = (r) => r.items.map((i) => `${i.kind}:${i.ref}`).join(' ');
const G = (x, y) => `${String(x).repeat(8)}-${String(x).repeat(4)}-4${String(x).repeat(3)}-8${String(x).repeat(3)}-${String(y).padStart(12, '0')}`;
const DANA = G(1, 1), APP = G(3, 1), MI = G(2, 4), SUB = 'aaaaaaaa-0000-4000-8000-000000000001', RG = `/subscriptions/${SUB}/resourceGroups/rg-app/providers`;
const S = { tenant: 'cccccccc-0000-4000-8000-000000000001', keep: [G(9, 1).replace(/9999-49/, '9999-49')] };
const every = Object.fromEntries(L.ORDER.map((k) => [k, L.KINDS[k].acts.map((a) => a.id)]));

const pages = fs.readdirSync(root + '/content').map((f) => fs.readFileSync(`${root}/content/${f}`, 'utf8'));
const lost = L.ORDER.flatMap((k) => L.KINDS[k].acts.map((x) => x.page)).filter((u) => { const [, id, at] = u.split('/'); return !pages.some((t) => new RegExp(`^id: ${id}$`, 'm').test(t) && new RegExp(`^:::step ${at} \\|`, 'm').test(t)); });
ok(!lost.length, 'every action links to a step that exists', lost);

console.log('\nreading a list');
const lists = {
  'sign-in names, one on each line': ['dana@contoso.com\nkim@contoso.com\n', 'user:dana@contoso.com user:kim@contoso.com'],
  'names with semicolons, the way Outlook copies them': ['dana@contoso.com; kim@contoso.com;lee@contoso.com', 'user:dana@contoso.com user:kim@contoso.com user:lee@contoso.com'],
  'the users export of the portal': [`\ufeffuserPrincipalName,displayName,surname,mail,givenName,id,userType,jobTitle\r\ndana@contoso.com,"Reyes, Dana",Reyes,d@contoso.com,Dana,${DANA},Member,\r\nkim_p.com#EXT#@contoso.onmicrosoft.com,Kim,,,,${G(1, 3)},Guest,\r\n`, 'user:dana@contoso.com user:kim_p.com#EXT#@contoso.onmicrosoft.com'],
  'the enterprise apps export of the portal': [`id,displayName,appId,createdDateTime,applicationType,accountEnabled\n${G(2, 1)},contoso-deploy,${APP},1/2/2026,Enterprise Application,True\n`, `app:${APP}`],
  'the all resources export of the portal': [`NAME,TYPE,RESOURCE GROUP,LOCATION,SUBSCRIPTION,RESOURCE LINK\nkv-app-prod,Key vault,rg-app,West Europe,Prod,https://portal.azure.com/#x\nstappprod,Storage account,rg-app,West Europe,Prod,\nvm-web01,Virtual machine,rg-app,West Europe,Prod,\nsql-app-prod,microsoft.sql/servers,rg-app,West Europe,Prod,\n`, 'vault:kv-app-prod storage:stappprod vm:vm-web01 other:sql-app-prod'],
  'a Resource Graph export': [`id,name,type\n${RG}/Microsoft.Web/sites/app-portal,app-portal,microsoft.web/sites\n${RG}/Microsoft.ManagedIdentity/userAssignedIdentities/id-app,id-app,microsoft.managedidentity/userassignedidentities\n`, `webapp:${RG}/Microsoft.Web/sites/app-portal identity:${RG}/Microsoft.ManagedIdentity/userAssignedIdentities/id-app`],
  'a mixed list with a type': [`Type;Id\nuser;dana@contoso.com\napp;${APP}\nMI;${MI}\nKey Vault;kv-app-prod\n`, `user:dana@contoso.com app:${APP} identity:${MI} vault:kv-app-prod`],
  'a mixed list without column names': [`user,dana@contoso.com\nvault,kv-app-prod\napp,${APP}\n`, `user:dana@contoso.com vault:kv-app-prod app:${APP}`],
  'one vault, without column names': ['vault,kv-app-prod', 'vault:kv-app-prod'],
  'cells copied out of Excel': [`UPN\tNotes\ndana@contoso.com\tclicked the link\n\n\nkim@contoso.com\t\n`, 'user:dana@contoso.com user:kim@contoso.com'],
  'an empty first line': ['\nType,Id\nvault,kv-app-prod\n', 'vault:kv-app-prod'],
  'two columns with the same name': ['UPN,Name,Name\ndana@contoso.com,Dana,Reyes\n', 'user:dana@contoso.com'],
  'a #TYPE line from Windows PowerShell': ['#TYPE System.Object\n"UPN","Notes"\n"dana@contoso.com","x"\n', 'user:dana@contoso.com'],
  'rows that are wider than the first, without column names': ['dana@contoso.com\nleft@contoso.com,kim@contoso.com,"two\nlines",lee@contoso.com', 'user:dana@contoso.com user:left@contoso.com user:kim@contoso.com user:lee@contoso.com'],
  'a machine with the ID of its disk next to it': [`id,type,diskId\n${RG}/Microsoft.Compute/virtualMachines/vm-web01,microsoft.compute/virtualmachines,${RG}/Microsoft.Compute/disks/d1\n`, `vm:${RG}/Microsoft.Compute/virtualMachines/vm-web01`],
};
// What must not be read as something else: the page and the script both skip these, and say so
const traps = {
  'the owner of a resource of an unknown type': ['Name,Type,Owner\nsql01,SQL server,dana@contoso.com\n', 1],
  'the creator of a resource, without a type': ['Name,createdBy\nd1,dana@contoso.com\n', 1],
  'the manager of a user who has no ID': ['Type,Title,Manager\nuser,Dana,boss@contoso.com\n', 1],
  'parts of a machine and of a vault': [`Type,Id\nvm,${RG}/Microsoft.Compute/virtualMachines/vm-web01/extensions/x\n,${RG}/Microsoft.KeyVault/vaults/kv-app-prod/secrets/db\nvault,${RG}/Microsoft.Sql/servers/s1\n`, 3],
  'parts, without column names': [`${RG}/Microsoft.Web/sites/app-portal/slots/staging\n`, 1],
};
for (const [t, [text, n]] of Object.entries(traps)) { const r = L.readList(text); ok(!r.items.length && r.skipped.length === n, `skipped: ${t}`, r); }
ok(show(L.readList('Id,Type\ndana@contoso.com,Contractor\n', 'user')) === 'user:dana@contoso.com', 'an unknown type gives way to the choice under “Everything is”');
for (const [t, [text, want]] of Object.entries(lists)) { const r = L.readList(text); ok(show(r) === want && !r.skipped.length, t, [show(r), r.skipped]); }
let r = L.readList(`${DANA}\n${G(1, 2)}\n`); ok(!r.items.length && r.skipped.length === 2 && /Everything is/.test(r.skipped[0].why), 'bare IDs ask what they are', r);
ok(show(L.readList(`${DANA}\n${G(1, 2)}\n`, 'user')) === `user:${DANA} user:${G(1, 2)}` && show(L.readList('kv-1\nkv-2', 'vault')) === 'vault:kv-1 vault:kv-2', 'and are read once that is chosen');
r = L.readList('dana@contoso.com\nDANA@contoso.com\n'); ok(r.items.length === 1 && r.twice === 1, 'the same person twice counts once');
r = L.readList('Type,Id\napp,contoso-deploy\nuser,Dana Reyes\nvault,https://kv\n'); ok(!r.items.length && r.skipped.map((x) => x.line).join() === '2,3,4' && /two apps can share/.test(r.skipped[0].why), 'names that aren’t safe are skipped, with the line number', r);
ok(/Save it as CSV/.test(L.readList('PK\u0003\u0004xx').skipped[0].why) && /as plain text/.test(L.readList('\u0000\u0001').skipped[0].why), 'an Excel workbook is explained');
ok(!L.readList('').items.length && !L.readList('\n \n').skipped.length, 'an empty list is just empty');
ok(show(L.readList(L.toCsv(L.readList(lists['a mixed list with a type'][0]).items))) === lists['a mixed list with a type'][1], 'its own .csv reads back the same');
ok(L.readList(L.TEMPLATE).items.length === 8 && !L.readList(L.TEMPLATE).skipped.length, 'the template reads completely');

console.log('\nnothing gets out of its quotes');
const evil = ["x'; Remove-Item C:\\ -Recurse #@contoso.com", 'a\u2019;calc;\u2018@contoso.com', '$(calc)@contoso.com', 'a`nb@contoso.com', '"a""b"@contoso.com', "=cmd|'/c calc'!A1@contoso.com", 'a@contoso.com\u2028calc', "kv'; calc; '", `${RG}/Microsoft.KeyVault/vaults/kv?x=1`, `/subscriptions/${SUB}/resourceGroups/a'b/providers/Microsoft.KeyVault/vaults/kv`, '__LIST__', '$Run'];
for (const k of ['', ...L.ORDER]) { const got = L.readList('Type,Id\n' + evil.map((e) => `${k},"${e.replace(/"/g, '""')}"`).join('\n'), k).items; if (got.length) ok(false, `rejects bad input as ${k || 'nothing'}`, got); }
ok(evil.every((e) => !L.readList(e, 'user').items.some((i) => /[;$`"\u2018\u2019\u2028|()]/.test(i.ref))), 'quotes, code and smart quotes never get through', evil.map((e) => L.readList(e, 'user').items));
const odd = L.pasteScript(L.readList("sam.o'neil@contoso.com").items, L.DEFAULTS, { tenant: "x'; calc", keep: ["'; calc", G(9, 1)] }, false);
ok(odd.includes("'sam.o''neil@contoso.com'") && !odd.includes('calc') && odd.includes(`$Keep   = @('${G(9, 1)}')`) && odd.includes("$Tenant = ''"), 'an apostrophe in a name is doubled, and settings that aren’t IDs are left out');

console.log('\nwriting the scripts');
const paste = L.pasteScript(L.readList(lists['a mixed list with a type'][0]).items, L.DEFAULTS, S, false), only = L.pasteScript(L.readList('dana@contoso.com').items, { ...L.DEFAULTS, user: ['disable'] }, S, true);
ok(paste.startsWith('& {\n') && paste.endsWith('\n}\n') && !/\n\s*\n/.test(paste), 'the script to paste is one block without empty lines');
ok(/\$Run = \$false/.test(paste) && /\$Run = \$true/.test(only), 'a practice run, unless asked for the real one');
ok(!/AzRestMethod -|function Search-Azure|# -+ storage/.test(only) && /# -+ users/.test(only), 'it holds only the parts it needs');
ok([paste, only, L.fileScript(every, S), L.undoFile(S), L.undoPaste(S, true)].every((s) => !/__[A-Z]+__|#@/.test(s) && !/[^\x00-\x7f]/.test(s)), 'nothing is left unfilled, and it is plain ASCII, which Windows PowerShell 5.1 needs');
ok(!/\?\?|\?\.|\s\?\s[^{]*\s:\s|-AsHashtable|ForEach-Object -Parallel|&&|\|\|/.test(L.fileScript(every, S).replace(/#.*$/gm, '').replace(/'[^'\n]*'|"[^"\n]*"/g, '')), 'no syntax that only PowerShell 7 understands');
ok(L.pasteScript([], L.DEFAULTS, S, true) === '' && L.pasteScript(L.readList('dana@contoso.com').items, { ...L.DEFAULTS, user: [] }, S, true) === '', 'nothing to do, no script');

// ---------- on a pretend tenant ----------
// A computer without the ICU library starts PowerShell only in the invariant mode. Newer versions can't load every module in that mode, so it is the second choice
const starts = (p, env) => { try { execFileSync(p, ['-NoProfile', '-c', '1'], { stdio: 'pipe', env }); return true; } catch { return false; } };
const modes = [process.env, { ...process.env, DOTNET_SYSTEM_GLOBALIZATION_INVARIANT: '1' }];
const [pwsh, env] = [process.env.PWSH, 'pwsh', os.homedir() + '/work/tools/ps/pwsh'].filter(Boolean).flatMap((p) => modes.map((m) => [p, m])).find(([p, m]) => starts(p, m)) ?? [];
if (!pwsh) console.log('\nSKIPPED: PowerShell isn’t here, so the scripts themselves were not run. Set PWSH to its path.');
else {
  console.log('\nrunning them on a pretend tenant');
  const keepCalls = process.env.CALLS, dump = [];
  const stage = async (steps, files = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contain-'));
    for (const [k, t] of Object.entries({ 'contain.ps1': L.fileScript(every, S), 'default.ps1': L.fileScript(L.DEFAULTS, S), 'undo.ps1': L.undoFile(S), ...files })) fs.writeFileSync(path.join(dir, k), t);
    const body = `$ErrorActionPreference = 'Stop'\n. '${root}/tests/tenant.ps1'\nSet-Location '${dir}'\n$out = @()\nfunction Do-It([string] $Name, [scriptblock] $What) { $Calls.Clear(); $err = ''; $text = try { (& $What *>&1 | ForEach-Object { "$_" }) -join "\`n" } catch { $err = "$_" }; $script:out += [pscustomobject]@{ name = $Name; text = "$text"; error = $err; calls = @($Calls | ForEach-Object { $_ }); world = (Get-World); ad = @($Ad); scopes = @($Scopes) } }\nDo-It start { }\n${steps}\nConvertTo-Json -InputObject $out -Depth 30 | Set-Content out.json\n`;
    fs.writeFileSync(path.join(dir, 'run-test.ps1'), body);
    await new Promise((done, no) => execFile(pwsh, ['-NoProfile', '-File', path.join(dir, 'run-test.ps1')], { env, timeout: 300_000 }, (e, so, se) => (e ? no(new Error(so + se)) : done())));
    const out = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(dir, 'out.json'), 'utf8')).map((o) => [o.name, { ...o, w: JSON.parse(o.world), writes: o.calls.filter((c) => !(c.method === 'GET' || /resourcegraph|getMemberGroups/i.test(c.uri))) }]));
    for (const o of Object.values(out)) dump.push(...o.calls);
    out.files = Object.fromEntries(fs.readdirSync(dir).filter((f) => /^contain-\d/.test(f)).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
    fs.rmSync(dir, { recursive: true, force: true });
    return out;
  };
  const everything = ['Type,Id', 'user,dana@contoso.com', "user,sam.o'neil@contoso.com", `user,${G(1, 3)}`, 'user,left@contoso.com', 'user,nobody@contoso.com', `user,${G(9, 1)}`, 'user,me@contoso.com', `app,${APP}`, `app,${G(2, 2)}`, `app,00000003-0000-0000-c000-000000000000`, `app,${G(4, 1)}`, `identity,${RG}/Microsoft.ManagedIdentity/userAssignedIdentities/id-app`, `identity,${APP}`, 'vault,kv-app-prod', 'vault,kv-shut', 'vault,kv-nowhere', 'storage,stappprod', 'vm,vm-web01', 'vm,vm-twin', 'webapp,app-portal', 'other,sql-app-prod', 'other,redis-stuck', `other,${RG}/Microsoft.Logic/workflows/flow-1`].join('\n');
  const undo = `Do-It undo { ./undo.ps1 -File (Get-ChildItem 'contain-*-undo.jsonl' | Select-Object -Last 1) -Run }`;
  const people = "dana@contoso.com\nsam.o'neil@contoso.com";
  const compare = Object.entries({ ...lists, ...traps }).map(([, [text]], i) => [`c${i}.csv`, text]);
  const reader = L.fileScript(every, S).replace(/# -+ sign in -+[\s\S]*$/, '').replace(/# -+ shared parts -+/, '$&');
  const [full, undone, pasted, wrong, refused, tiny, read, throttled, failed, hand, self, azself, noself, odds, many, grouped, locked, wrongkeep, ownapp, nogroups, twice] = await Promise.all([
    stage(`Do-It look { ./contain.ps1 -Path ./all.csv }\nDo-It run { ./contain.ps1 -Path ./all.csv -Run }\nStart-Sleep 1\nDo-It again { ./contain.ps1 -Path ./all.csv }`, { 'all.csv': everything }),
    stage(`Do-It run { ./default.ps1 -Path ./all.csv -Run }\nDo-It undolook { ./undo.ps1 -File (Get-ChildItem 'contain-*-undo.jsonl') }\n${undo}`, { 'all.csv': everything }),
    stage(`Do-It look { . ([scriptblock]::Create((Get-Content -Raw look.txt))) }\nDo-It run { . ([scriptblock]::Create((Get-Content -Raw run.txt))) }\nDo-It undolook { . ([scriptblock]::Create((Get-Content -Raw undolook.txt))) }\nDo-It undo { . ([scriptblock]::Create((Get-Content -Raw undo.txt))) }`, { 'look.txt': L.pasteScript(L.readList(everything).items, L.DEFAULTS, S, false), 'run.txt': L.pasteScript(L.readList(everything).items, L.DEFAULTS, S, true), 'undolook.txt': L.undoPaste(S, false), 'undo.txt': L.undoPaste(S, true) }),
    stage(`$global:SignedOut = $false; $global:Scopes = $Delegated; $global:GraphTenant = 'dddddddd-0000-4000-8000-000000000001'\nDo-It graph { ./contain.ps1 -Path ./a.csv -Run }\n$global:GraphTenant = '${S.tenant}'; $global:AzureTenant = 'dddddddd-0000-4000-8000-000000000001'\nDo-It azure { ./contain.ps1 -Path ./b.csv -Run }\nDo-It empty { ./contain.ps1 -Path ./none.csv -Run }`, { 'a.csv': people, 'b.csv': 'vault,kv-app-prod', 'none.csv': 'Type,Id\n' }),
    stage(`$global:Refuse = '*kv-app-prod'\nDo-It run { ./contain.ps1 -Path ./all.csv -Run }`, { 'all.csv': 'vault,kv-app-prod\nstorage,stappprod' }),
    stage(`Do-It ids { ./default.ps1 -Path ./ids.csv -Type user -Run }\nDo-It notype { ./default.ps1 -Path ./ids.csv -Run }\nDo-It mail { ./default.ps1 -Path ./mail.csv }`, { 'ids.csv': DANA, 'mail.csv': 'dana.reyes@contoso.com' }),
    stage(compare.map(([f]) => `Do-It ${f.slice(0, -4)} { ./reader.ps1 -Path ./${f} }`).join('\n'), { ...Object.fromEntries(compare), 'reader.ps1': reader + "\nforeach ($k in 'user','app','identity','vm','webapp','vault','storage','other') { foreach ($x in $List[$k]) { \"${k}:$x\" } }\n" }),
    stage(`$global:Throttle = '*virtualmachines*'\nDo-It run { ./contain.ps1 -Path ./all.csv -Run }`, { 'all.csv': 'vm,vm-web01\nstorage,stappprod\ndana@contoso.com\nvault,kv-app-prod' }),
    stage(`$global:RefuseGraph = '/users/*0001'\nDo-It run { ./default.ps1 -Path ./a.csv -Run }\n$global:RefuseGraph = ''; $global:People[0].accountEnabled = $false\n${undo}`, { 'a.csv': people }),
    stage(`$global:NoReset = $true\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }\nDo-It look { ./contain.ps1 -Path ./a.csv }\nStart-Sleep 1\nDo-It more { ./contain.ps1 -Path ./b.csv -Run }\nDo-It undo { ./undo.ps1 -File (Get-ChildItem 'contain-*-undo.jsonl' | Select-Object -First 1) -Run }\nfunction global:Get-Command { [CmdletBinding()] param($Name) if ($Name -ne 'Disable-ADAccount') { Microsoft.PowerShell.Core\\Get-Command $Name -ErrorAction SilentlyContinue } }\nDo-It nomodule { ./contain.ps1 -Path ./a.csv }`, { 'a.csv': "sam.o'neil@contoso.com", 'b.csv': 'dana@contoso.com' }),
    stage(`$global:SignedOut = $false; $global:Scopes = @(); $global:AuthType = 'AppOnly'; $global:AzureAccount = '33333333-3333-4333-8333-000000000001'\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }`, { 'a.csv': `app,${APP}\napp,${G(2, 2)}` }),
    stage(`$global:AzureAccount = 'dana@contoso.com'\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }`, { 'a.csv': people }),
    stage(`$global:NoMe = $true\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }\nDo-It look { ./contain.ps1 -Path ./a.csv }\nDo-It own { ./own.ps1 -Path ./a.csv -Run }`, { 'a.csv': people, 'own.ps1': L.fileScript(every, S).replace('$Own    = @()', `$Own    = @('${DANA}')`) }),
    stage(`New-Item -ItemType Directory 'case [12]' | Out-Null; Set-Location -LiteralPath 'case [12]'\n$global:Power = 'PowerState/stopped'; $global:Blind = '*/basicpublishing*/scm'; $global:Arm.Values | Where-Object name -EQ stappprod | ForEach-Object { $_.properties | Add-Member publicNetworkAccess Disabled; $_.properties.networkAcls | Add-Member resourceAccessRules @([pscustomobject]@{ tenantId = 't'; resourceId = 'r' }) }\nDo-It run { ../contain.ps1 -Path ../a.csv -Run }\nDo-It undo { ../undo.ps1 -File (Get-ChildItem -Filter 'contain-*-undo.jsonl')[0].FullName -Run }\nSet-Location ..\nDo-It bare { ./bare.ps1 -Path ./a.csv }`, { 'a.csv': `vm,vm-web01\nwebapp,app-portal\nstorage,stappprod\nvm,/subscriptions/${SUB}/resourceGroups/rg-dr/providers/Microsoft.Compute/virtualMachines/vm-twin`, 'bare.ps1': L.fileScript(every, { tenant: '', keep: [] }) }),
    stage(`$v = $global:Arm.Values | Where-Object name -EQ kv-app-prod; $v.properties.accessPolicies = @(1..200 | ForEach-Object { [pscustomobject]@{ objectId = "x$_" } }) + $v.properties.accessPolicies\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }\n$global:SignedOut = $true\n${undo}`, { 'a.csv': `identity,${MI}\napp,${APP}` }),
    stage(`$g = '88888888-0000-4000-8000-000000000002'; $global:Groups['${MI}'] = @($g); $global:Groups['${DANA}'] += $g; $v = $global:Arm.Values | Where-Object name -EQ kv-app-prod; $v.properties.accessPolicies += [pscustomobject]@{ objectId = $g }\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }\nDo-It look { ./contain.ps1 -Path ./a.csv }`, { 'a.csv': `identity,${MI}\nuser,dana@contoso.com` }),
    stage(`function global:Export-Csv { param([Parameter(ValueFromPipeline = $true)] $InputObject, $LiteralPath, [switch] $Append, $Encoding, [switch] $NoTypeInformation) process { if ($global:Written++) { throw 'The log is being used by another process.' } } }\nfunction global:Add-Content { param([Parameter(ValueFromPipeline = $true)] $Value, $LiteralPath, $Encoding) process { if ($Value -like '*"failed"*') { throw 'The undo file is being used by another process.' }; $Value | Microsoft.PowerShell.Management\\Add-Content -LiteralPath $LiteralPath -Encoding UTF8 } }\n$global:RefuseGraph = '/users/*0001'\nDo-It run { ./default.ps1 -Path ./a.csv -Run }`, { 'a.csv': people + '\nvault,kv-app-prod' }),
    stage(`Do-It own { ./own.ps1 -Path ./a.csv -Run }\nDo-It keep { ./keep.ps1 -Path ./a.csv -Run }`, { 'a.csv': people, 'own.ps1': L.fileScript(every, S).replace('$Own    = @()', "$Own    = @('me@contoso.com')"), 'keep.ps1': L.fileScript(every, S).replace(/^\$Keep   = .*$/m, "$Keep   = @('emergency1@contoso.com')") }),
    stage(`$global:SignedOut = $false; $global:Scopes = $Delegated; $global:OwnApp = '${APP}'\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }`, { 'a.csv': `app,${APP}\napp,${G(2, 2)}` }),
    stage(`$global:Groups['${G(1, 2)}'] = $global:Groups['${DANA}']; $global:Throttle = '*88888888*'\nDo-It run { ./contain.ps1 -Path ./a.csv -Run }\n$global:Throttle = '*roleassignments*11111111*'; Do-It direct { ./contain.ps1 -Path ./a.csv }\n$global:Throttle = '*'; $global:ThrottleTimes = 2; $global:Slept = 0\nDo-It wait { ./contain.ps1 -Path ./a.csv; "slept $($global:Slept)" }`, { 'a.csv': people + `\nidentity,${MI}` }),
    stage(`Do-It one { ./contain.ps1 -Path ./a.csv -Run }\nStart-Sleep 2\nDo-It two { ./contain.ps1 -Path ./b.csv -Run }\nDo-It undo { . ([scriptblock]::Create((Get-Content -Raw undo.txt))) }\n$old = (Get-ChildItem 'contain-*-undo.jsonl' | Select-Object -First 1).Name\nDo-It older { . ([scriptblock]::Create(((Get-Content undo.txt) -replace '^\\$File = .*$', "\`$File = '$old'") -join "\`n")) }\nDo-It file { ./undo.ps1 -File $old }`, { 'a.csv': 'dana@contoso.com', 'b.csv': 'vault,kv-app-prod', 'undo.txt': L.undoPaste(S, true) }),
  ]);
  const zipped = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  fs.writeFileSync(zipped + '/kit.zip', L.kit(L.readList("sam.o'neil@contoso.com\nvault,kv-app-prod").items, L.DEFAULTS, S)); fs.writeFileSync(zipped + '/empty.zip', L.kit([], L.DEFAULTS, S));
  const kit = await new Promise((done) => execFile(pwsh, ['-NoProfile', '-c', `$ErrorActionPreference = 'Stop'; . '${root}/tests/tenant.ps1'; Set-Location '${zipped}'; Expand-Archive kit.zip .; Expand-Archive empty.zip empty; ./contain-from-list.ps1 -Path ./list.csv -Run; ./undo-containment.ps1 -File (Get-ChildItem contain-*-undo.jsonl); (Get-ChildItem empty).Name; try { ./contain-from-list.ps1 -Path ./empty/list-template.csv -Run } catch { "stopped: $_" }`], { env, timeout: 60_000 }, (e, so, se) => done(so + se)));
  fs.rmSync(zipped, { recursive: true, force: true });
  ok(/sam\.o'neil@contoso\.com: disable the account: done/.test(kit) && /kv-app-prod: close it to the internet: done/.test(kit) && /2 changes to put back|3 changes to put back/.test(kit) && /list-template\.csv/.test(kit), 'the .zip extracts, and its script, list and undo run as they are', kit);
  ok(/0 changes made/.test(kit), 'the template, run as it is, touches nothing', kit.slice(-900));
  const lines = (o, re) => o.text.split('\n').filter((l) => re.test(l)), has = (o, ...res) => res.every((re) => re.test(o.text));
  const start = full.start.world;
  ok(!full.look.error && full.look.world === start && !full.look.writes.length && has(full.look, /Practice run: nothing will change/, /Nothing was changed/), 'a practice run changes nothing at all', [full.look.error, full.look.writes, full.look.text.slice(-300)]);
  const plan = lines(full.look, /would do this$/).map((l) => l.replace(/: would do this$/, '')), did = lines(full.run, /: done$/).map((l) => l.replace(/: done$/, ''));
  ok(!full.run.error && plan.length > 25 && plan.filter((p) => !/corp\.contoso/.test(p)).every((p) => did.includes(p)), 'the real run does everything the practice run said', [full.run.error, plan.filter((p) => !did.includes(p))]);
  const w = full.run.w, user = (id) => w.people.find((x) => x.id === id), sp = (id) => w.sps.find((x) => x.id === id), arm = (re) => w.arm.find((x) => re.test(x.id ?? '')) ;
  ok(!user(DANA).accountEnabled && !user(G(1, 2)).accountEnabled && !user(G(1, 3)).accountEnabled, 'the people are disabled');
  ok(user(G(9, 1)).accountEnabled && user(G(9, 9)).accountEnabled && lines(full.run, /skipped: this is your own account, or one you must keep/).length === 2, 'the emergency account and your own are not, although the list named them');
  ok(full.run.writes.filter((c) => /revokeSignInSessions/.test(c.uri)).length === 3 && has(full.run, /LEFT: this does nothing for a guest/), 'sessions end for members, and it says that guests are different', full.run.writes.filter((c) => /revoke/.test(c.uri)).map((c) => c.uri));
  ok(full.run.writes.filter((c) => /passwordProfile/.test(c.body ?? '')).length === 2 && has(full.run, /LEFT: the password lives somewhere else/), 'passwords change only for cloud accounts', full.run.writes.filter((c) => /passwordProfile/.test(c.body ?? '')).map((c) => c.uri));
  ok(full.run.ad.join('|') === 'off S-1-5-21-1-2-3-1104 corp.contoso.com|password S-1-5-21-1-2-3-1104 corp.contoso.com|password S-1-5-21-1-2-3-1104 corp.contoso.com', 'the synced account is disabled in its own domain, with two password resets', full.run.ad);
  ok(full.run.w.devices.every((d) => !d.accountEnabled) && full.run.writes.filter((c) => /\/devices\//.test(c.uri)).length === 1, 'its devices are disabled, and the one that was off is left');
  ok(has(full.run, /nobody@contoso\.com: look it up: FAILED: not found/, /kv-nowhere: look it up: FAILED: not found/, /vm-twin: look it up: FAILED: 2 resources have this name/), 'unknown names and names that fit two things are reported', lines(full.run, /look it up/));
  ok(!sp(G(2, 1)).accountEnabled && !sp(G(2, 2)).accountEnabled && sp(G(2, 3)).accountEnabled && has(full.run, /Microsoft owns this app/), 'both apps are disabled, and Microsoft’s own is not');
  ok(lines(full.run, /contoso-deploy.*disable it/).length === 1 && lines(full.run, /Vendor backup.*disable it/).length === 1 && !has(full.run, /no app with this ID/), 'an application ID, an enterprise app ID and a registration ID all find the app, once', lines(full.run, /contoso-deploy.*disable it/));
  ok(w.owners[G(4, 1)].length === 0 && w.owners[G(2, 1)].join() === G(9, 1), 'its owners are gone, apart from the emergency account', w.owners);
  ok(!w.apps[0].passwordCredentials.length && !w.apps[0].keyCredentials.length && !w.trusts[G(4, 1)].length && !sp(G(2, 2)).passwordCredentials.length && has(full.run, /Vendor backup.*LEFT: it is registered in another tenant/), 'every secret, certificate and trust is deleted');
  ok(!w.grants[MI].length && has(full.run, /this is an app and not a managed identity/) && sp(MI).accountEnabled, 'the managed identity loses its permissions, and nobody tries to disable it');
  ok(!w.arm.some((x) => /r1$|r2$/.test(x.id)) && w.arm.some((x) => /r4$/.test(x.id)) && w.arm.some((x) => /r3$/.test(x.id)) && has(full.run, /LEFT: it comes from the group 88888888/), 'direct roles go, the group’s role is reported, and the emergency account keeps its own', w.arm.filter((x) => /roleAssign/.test(x.id)).map((x) => x.id));
  const kv = arm(/kv-app-prod$/).properties, st = arm(/stappprod$/).properties;
  ok(kv.accessPolicies.length === 1 && kv.accessPolicies[0].objectId === G(9, 9), 'the identity is off the vault’s access list, and the other entry stays', kv.accessPolicies);
  ok(kv.publicNetworkAccess === 'Disabled' && kv.networkAcls.bypass === 'None' && kv.enabledForTemplateDeployment === false && has(full.run, /kv-shut: close it to the internet: already closed/), 'the vault is closed');
  ok(st.publicNetworkAccess === 'Disabled' && st.allowSharedKeyAccess === false && st.allowBlobPublicAccess === false && st.networkAcls.ipRules[0].value === '203.0.113.9' && full.run.writes.filter((c) => /regenerateKey|revokeUserDelegationKeys/.test(c.uri)).length === 3, 'storage is closed, refuses keys, and has new ones');
  ok(/ir-isolate-vm-web01$/.test(arm(/vm-web01-nic$/).properties.networkSecurityGroup.id) && arm(/vm-web01-nic$/).tags.team === 'web' && arm(/ir-isolate-vm-web01$/).properties.securityRules.length === 2 && w.off, 'the machine is behind a wall and off, and its network card keeps its tags');
  ok(w.arm.filter((x) => x.properties?.state).every((x) => x.properties.state === 'Stopped') && w.arm.filter((x) => x.type === 'policy').length === 4 && w.arm.filter((x) => x.type === 'policy').every((x) => x.properties.allow === false), 'the web app and its slot are stopped and refuse publishing passwords');
  ok(arm(/sql-app-prod$/).properties.publicNetworkAccess === 'Disabled' && has(full.run, /redis-stuck: check it: FAILED: it still says Enabled/, /flow-1: close it to the internet: LEFT/) && full.run.writes.some((c) => /servers\/sql-app-prod\?api-version=2023-08-01$/.test(c.uri)), 'other services close with a released API version, and one that didn’t is caught');
  const rest = lines(full.again, /would do this$/); ok(rest.every((l) => /sessions|password|replace key|SAS links|redis-stuck|remove a permission|corp\.contoso/.test(l)), 'a practice run afterwards finds nothing left to cut', rest);
  ok(!JSON.stringify([full.run.text, full.files]).includes('TOP-SECRET'), 'new keys are never shown or written down');
  const log = Object.values(full.files).filter((t) => /^"Time"/.test(t.replace(/^\ufeff/, '')));
  ok(log.length === 3 && log.some((t) => /"done"/.test(t)), 'every run leaves a log', Object.keys(full.files));
  ok(full.look.scopes.includes('User-PasswordProfile.ReadWrite.All') && !tiny.mail.scopes.some((s) => /Password|AccessAsUser|Application/.test(s)), 'it asks only for the permissions it needs', [full.look.scopes, tiny.mail.scopes]);

  const norm = (x) => JSON.stringify(x, (k, y) => (y && typeof y === 'object' && !Array.isArray(y) ? Object.fromEntries(Object.entries(y).filter(([, z]) => z !== null).sort(([a], [b]) => (a < b ? -1 : 1))) : y));
  const settle = (world) => { const x = structuredClone(world); x.arm = x.arm.filter((a) => a.type !== 'policy' && !/ir-isolate/.test(a.id)).sort((a, b) => (a.id < b.id ? -1 : 1)); for (const a of x.arm) { const p = a.properties ?? {}; if (/vaults\/|stappprod/.test(a.id) && !/kv-shut/.test(a.id)) { if (p.publicNetworkAccess === 'Enabled') delete p.publicNetworkAccess; if (p.allowSharedKeyAccess === true) delete p.allowSharedKeyAccess; if (/vaults/.test(a.id)) delete p.networkAcls; if (p.networkAcls && !p.networkAcls.resourceAccessRules?.length) delete p.networkAcls.resourceAccessRules; p.accessPolicies?.sort((m, o) => (m.objectId < o.objectId ? -1 : 1)); } delete p.provisioningState; } for (const k of Object.keys(x.owners)) x.owners[k].sort(); for (const k of Object.keys(x.grants)) x.grants[k].forEach((g) => { delete g.id; delete g.resourceDisplayName; }); return norm(x); };
  ok(!undone.undolook.writes.length && undone.undolook.world === undone.run.world, 'the undo also starts with a practice run');
  const [was, back] = [settle(JSON.parse(undone.start.world)), settle(JSON.parse(undone.undo.world))];
  const at = [...was].findIndex((c, i) => c !== back[i]);
  ok(!undone.undo.error && /Finished\. 0 failed/.test(undone.undo.text) && was === back, 'the undo puts the tenant back the way it was', [undone.undo.error, undone.undo.text.slice(-300), was.slice(at - 120, at + 120), back.slice(at - 120, at + 120)]);
  ok(undone.undo.w.arm.find((x) => /r2$/.test(x.id)).properties.conditionVersion === '2.0', 'with the condition that a role had');
  const [was2, back2] = [settle(JSON.parse(pasted.start.world)), settle(JSON.parse(pasted.undo.world))];
  ok(!pasted.look.error && !pasted.look.writes.length && pasted.look.world === pasted.start.world, 'the script to paste: a practice run changes nothing', pasted.look.error);
  ok(!pasted.run.error && settle(JSON.parse(pasted.run.world)) === settle(JSON.parse(undone.run.world)), 'the script to paste does the same as the one that reads the file', pasted.run.error);
  ok(!pasted.undo.error && was2 === back2, 'and its undo works too', [pasted.undo.error, pasted.undo.text.slice(-300)]);
  ok(/signed in to tenant dddddddd/.test(wrong.graph.error) && /signed in to tenant dddddddd/.test(wrong.azure.error) && !wrong.graph.writes.length && !wrong.azure.writes.length, 'it refuses to run in another tenant', [wrong.graph.error, wrong.azure.error]);
  ok(/nothing in the list/.test(wrong.empty.error), 'an empty list stops with a plain message', wrong.empty.error);
  ok(/kv-app-prod: close it to the internet: FAILED: The client does not have authorization/.test(refused.run.text) && /1 failed/.test(refused.run.text) && refused.run.w.arm.find((x) => /stappprod$/.test(x.id)).properties.publicNetworkAccess === 'Disabled', 'a refusal is reported, and the rest still happens', refused.run.text);
  ok(!tiny.ids.w.people[0].accountEnabled && /nothing in the list/.test(tiny.notype.error) && /can't tell what this is/.test(tiny.notype.text + tiny.notype.error) | 1 && /dana@contoso\.com: disable the account: would do this|dana@contoso\.com: disable the account: already off/.test(tiny.mail.text), 'bare IDs with -Type, and an email address that isn’t the sign-in name', [tiny.ids.error, tiny.notype.error, tiny.mail.text]);
  compare.forEach(([f, text], i) => { const o = read[f.slice(0, -4)], mine = L.readList(text).items.map((x) => `${x.kind}:${x.ref}`).sort().join(' '); ok(!o.error && (!traps[Object.keys({ ...lists, ...traps })[i]] || o.text.split('read it: FAILED').length - 1 === Object.values(traps)[i - Object.keys(lists).length][1]) && o.text.split('\n').filter((l) => /^\w+:/.test(l)).sort().join(' ') === mine, `PowerShell reads the same as the page: ${Object.keys({ ...lists, ...traps })[i]}`, [o.error, o.text, mine]); });
  const res = (o, name) => o.w.arm.find((x) => x.name === name)?.properties;
  ok(!throttled.run.error && has(throttled.run, /vm-web01: look it up: FAILED: the search didn't work/, /1 failed/, /Undo: /) && !has(throttled.run, /vm-web01.*not found/) && res(throttled.run, 'stappprod').publicNetworkAccess === 'Disabled' && res(throttled.run, 'kv-app-prod').publicNetworkAccess === 'Disabled', 'a search that fails is reported, and everything else is still closed', [throttled.run.error, throttled.run.text]);
  ok(has(failed.run, /dana@contoso\.com: disable the account: FAILED/) && !failed.undo.w.people[0].accountEnabled && failed.undo.w.people[1].accountEnabled && has(failed.undo, /dana@contoso\.com: undo: disable the account: skipped, because the change itself had failed/, /Finished\. 0 failed/), 'the undo leaves alone what the script failed to change', failed.undo.text);
  ok(has(hand.run, /disable it in corp\.contoso\.com too: done/, /reset its password in corp\.contoso\.com twice: FAILED/) && has(hand.look, /disable it in corp\.contoso\.com too: already off/) && has(hand.nomodule, /too: FAILED: The ActiveDirectory module is missing/), 'Active Directory: each step says what happened to it, and the practice run looks first', [hand.run.text, hand.look.text, hand.nomodule.text, hand.nomodule.error]);
  ok(has(hand.undo, /LEFT: do this by hand: Enable-ADAccount -Identity S-1-5-21-1-2-3-1104 -Server corp\.contoso\.com/, /1 left for you/, /Also here: contain-/), 'the undo names what it can’t put back in Active Directory, and the undo files of other runs', hand.undo.text);
  ok(!self.run.error && self.run.w.sps[0].accountEnabled && !self.run.w.sps[1].accountEnabled && has(self.run, /skipped: this is the app you run this with/), 'an app that runs the script is not cut off by it', [self.run.error, self.run.text]);
  ok(azself.run.w.people[0].accountEnabled && !azself.run.w.people[1].accountEnabled, 'nor is the account that Azure is signed in with', [azself.run.error, azself.run.text]);
  ok(/Couldn't look up the account.*Nothing was changed/.test(noself.run.error) && !noself.run.writes.length && !noself.look.error && !noself.own.error && noself.own.w.people[0].accountEnabled && !noself.own.w.people[1].accountEnabled, 'if it can’t tell who you are it stops, until you say so', [noself.run.error, noself.look.error, noself.own.error]);
  ok(!odds.run.error && !odds.undo.error && odds.undo.w.off && has(odds.run, /it was not running, so the undo will not start it.*done/), 'a folder with brackets works, and the undo doesn’t start a machine that was off', [odds.run.error, odds.undo.error, odds.run.text]);
  ok(has(odds.run, /vm-twin: cut it off the network: FAILED: no network card found/), 'a machine without a network card is never called cut off');
  const door = (o, d) => o.w.arm.filter((x) => x.type === 'policy' && x.properties.allow === false).length;
  ok(door(odds.run) === 4 && door(odds.undo) === 2 && has(odds.run, /for scm \(couldn't read what it was, so there is no undo\): done/), 'a setting it couldn’t read is closed, and stays closed after the undo', [door(odds.run), door(odds.undo)]);
  ok(res(odds.run, 'stappprod').networkAcls.bypass === 'None' && !res(odds.run, 'stappprod').networkAcls.resourceAccessRules.length && res(odds.undo, 'stappprod').networkAcls.resourceAccessRules.length === 1 && res(odds.undo, 'stappprod').networkAcls.bypass === 'AzureServices', 'storage with public access off still loses its exceptions, and gets them back');
  ok(has(odds.bare, /No emergency accounts are set/, /No tenant is set/) && !has(odds.run, /No emergency accounts are set|No tenant is set/) && ![odds, full, hand].some((o) => /obsolete/.test(o.run.text)), 'it warns when no emergency account or tenant is set, and about nothing else', odds.bare.text.slice(0, 400));
  ok(res(many.run, 'kv-app-prod').accessPolicies.length === 201 && !res(many.run, 'kv-app-prod').accessPolicies.some((a) => a.objectId === MI), 'the 201st entry of an access list is found', res(many.run, 'kv-app-prod').accessPolicies.length);
  ok(has(many.run, /id-app: Entra role Application Administrator: LEFT/) && !has(many.run, /id-app: a permission on .*LEFT/), 'roles in Entra ID are named, because they stay', many.run.text);
  const machine = lines(throttled.run, /LEFT: list this identity/).length, vm = lines(odds.run, /the identity of vm-web01: a permission on Microsoft Graph: LEFT/).length;
  ok(!machine && vm === 1 && has(odds.run, /the identity of vm-web01: Entra role Application Administrator: LEFT/), 'so are the permissions of a machine’s identity', odds.run.text);
  ok(['Application.Read.All', 'AppRoleAssignment.ReadWrite.All', 'Directory.Read.All', 'Application.ReadWrite.All'].every((x) => many.undo.scopes.includes(x)) && /Finished\. 0 failed/.test(many.undo.text), 'the undo asks for what owners and permissions need', [many.undo.scopes, many.undo.text, many.undo.error]);
  ok(['run', 'look'].every((x) => ['id-app', 'dana@contoso.com'].every((who) => has(grouped[x], new RegExp(`${who}: access list of the vault kv-app-prod: LEFT: it comes from the group 88888888-0000-4000-8000-000000000002`)))) && has(grouped.run, /dana@contoso\.com: role Contributor on .*LEFT: it comes from the group 88888888-0000-4000-8000-000000000001/), 'a group on a vault’s access list is named, for everyone in the list who is in it', [grouped.run.error, grouped.run.text]);
  ok(!locked.run.error && !locked.run.w.people[1].accountEnabled && res(locked.run, 'kv-app-prod').publicNetworkAccess === 'Disabled' && has(locked.run, /log can't be written/, /dana@contoso\.com: disable the account: FAILED/, /couldn't be noted in the undo file/, /changes made/, /missing from it/), 'a log that can’t be written doesn’t stop the rest', [locked.run.error, locked.run.text]);
  ok([wrongkeep.own, wrongkeep.keep].every((o) => /is not an object ID.*Nothing was changed/.test(o.error) && !o.writes.length), 'a sign-in name in $Own or $Keep stops the script, because it would protect nobody', [wrongkeep.own.error, wrongkeep.keep.error]);
  ok(!ownapp.run.error && ownapp.run.w.sps[0].accountEnabled && !ownapp.run.w.sps[1].accountEnabled, 'an app of their own that they sign in through is left alone', [ownapp.run.error, ownapp.run.text]);
  ok(!nogroups.run.error && has(nogroups.run, /dana@contoso\.com: remove the role Owner.*: done/, /dana@contoso\.com, sam\.o'neil@contoso\.com: look for .*their groups: FAILED/, /id-app: take it off the access list of the vault kv-app-prod: done/) && !has(nogroups.run, /find their Azure roles.*FAILED/), 'a failed search for groups names that search and the people it was for', [nogroups.run.error, nogroups.run.text]);
  ok(!nogroups.direct.error && has(nogroups.direct, /dana@contoso\.com.*: find their Azure roles: FAILED/, /role Contributor on .*LEFT: it comes from the group/), 'a failed search for roles doesn’t stop the others', [nogroups.direct.error, nogroups.direct.text]);
  ok(!nogroups.wait.error && has(nogroups.wait, /slept 10/) && !has(nogroups.wait, /FAILED/), 'a search that Azure slows down is tried again', [nogroups.wait.error, nogroups.wait.text]);
  ok(undone.run.world !== undone.undo.world && undone.undo.w.arm.find((x) => /r2$/.test(x.id)).properties.description === 'for the nightly job', 'a role comes back with its description');
  ok(res(twice.undo, 'kv-app-prod').publicNetworkAccess === 'Enabled' && !twice.undo.w.people[0].accountEnabled && /Finished\.[^]*Also here: contain-.*line that starts with \$File =/.test(twice.undo.text) && !twice.older.error && twice.older.w.people[0].accountEnabled && /Nothing was changed\.[^]*Also here: .*-File/.test(twice.file.text), 'the pasted undo says how to reach an earlier run, and that works', [twice.undo.text, twice.older.error, twice.older.text, twice.file.text]);
  ok(/attacker added comes back too/.test(L.undoPaste(S, false)) && !/find their Azure roles and vault access/.test(L.fileScript(every, S)), 'the undo to paste warns about what the attacker added');
  if (keepCalls) fs.writeFileSync(keepCalls, JSON.stringify(dump));
}
console.log(`\n${n} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
