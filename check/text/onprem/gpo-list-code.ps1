& {
# Lists every policy that runs something, installs something, switches protection off or changes who is an administrator, newest first. Changes nothing.
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$disk   = (Get-SmbShare -Name SYSVOL -ErrorAction SilentlyContinue).Path      # on a controller, read from its own disk. That works while the share is closed
$share  = if ($disk) { $disk } else { "\\$dc\SYSVOL" }
if (-not (Test-Path "$share\$($domain.DNSRoot)\Policies" -ErrorAction SilentlyContinue)) { throw "I can't read the policy files in $share. Run this on a domain controller, as administrator." }
$unread = @()
$links  = @{}   # where each policy is used. It can hang on a site too
$afar   = @()   # links to a policy that this domain doesn't have. An attacker can keep one on a machine of their own
foreach ($base in $domain.DistinguishedName, "CN=Sites,$((Get-ADRootDSE -Server $dc).configurationNamingContext)") {
    foreach ($place in Get-ADObject -LDAPFilter '(gPLink=*)' -SearchBase $base -Server $dc -Properties gPLink) {
        foreach ($l in [regex]::Matches($place.gPLink, '\[([^\]]+);\d+\]')) {
            $to = $l.Groups[1].Value
            if ($to -match '\{[0-9A-F-]{36}\}') { $links[$Matches[0]] += @($place.DistinguishedName) }
            if ($to -notlike "LDAP://CN={*},CN=Policies,CN=System,$($domain.DistinguishedName)") { $afar += "$($place.DistinguishedName) uses $to" }
        }
    }
}
# Rights that make an account as strong as an administrator, and who has them on any Windows
$strong = 'SeTcb|SeDebug|SeBackup|SeRestore|SeTakeOwnership|SeLoadDriver|SeImpersonate|SeAssignPrimaryToken|SeCreateToken|SeEnableDelegation|SeManageVolume'
$normal = '^\*?S-1-5-(6|18|19|20|32-(544|549|550|551|568)|(80|82|83|99)-.+|21-.+-(500|512|519))$'
function Get-Name([string] $Who) { if ($Who -notlike '`*S-1-*') { return $Who }; try { (New-Object Security.Principal.SecurityIdentifier $Who.Substring(1)).Translate([Security.Principal.NTAccount]).Value } catch { $Who.Substring(1) } }

$at       = @{ SearchBase = "CN=Policies,CN=System,$($domain.DistinguishedName)"; SearchScope = 'OneLevel'; Server = $dc }
$policies = @(Get-ADObject @at -LDAPFilter '(objectClass=groupPolicyContainer)' -Properties displayName, whenChanged, flags, gPCFileSysPath)
$policies += @(Get-ADObject @at -LDAPFilter '(!(objectClass=top))' | ForEach-Object { [pscustomobject]@{ Name = $_.DistinguishedName -replace '^CN=([^,]+),.*$', '$1'; displayName = 'HIDDEN FROM YOU' } })      # machines still use it, and its files can often be read
if (-not $policies) { throw "I can't see any policy in this domain. Somebody hides them, or your account may not read them." }
$list = foreach ($policy in $policies) {
    $name = if ($policy.displayName) { $policy.displayName } else { 'no name' }      # a policy that somebody never finished making
    # Read the files too, because a policy works through its files and not only through the directory
    $files = @(Get-ChildItem -LiteralPath "$share\$($domain.DNSRoot)\Policies\$($policy.Name)" -Recurse -Force -File -ErrorAction SilentlyContinue -ErrorVariable no)
    $runs  = @(
    # Machines fetch the files from the place that is written here. Another place than your own share is an attack, so don't open it from this window
    if ($policy.gPCFileSysPath -and $policy.gPCFileSysPath.TrimEnd('\') -ne "\\$($domain.DNSRoot)\sysvol\$($domain.DNSRoot)\Policies\$($policy.Name)") { "FILES FROM ANOTHER PLACE: $($policy.gPCFileSysPath)" }
    foreach ($f in $files) {
        $side = if ($f.FullName -match '\\Machine\\') { 'computer' } else { 'user' }
        $text = try { if ($f.Name -match '\.(xml|ini|inf)$') { Get-Content -LiteralPath $f.FullName -Raw } elseif ($f.Name -eq 'Registry.pol') { [Text.Encoding]::Unicode.GetString([IO.File]::ReadAllBytes($f.FullName)) } } catch { $no += $_ }
        switch -Regex ($f.Name) {
            '^ScheduledTasks\.xml$' { "$side task: " + (([regex]::Matches($text, '<Command>(.*?)</Command>(?:\s*<Arguments>(.*?)</Arguments>)?|appName="([^"]+)"') | ForEach-Object { ($_.Groups[1..3].Value | Where-Object { $_ }) -join ' ' }) -join ', ') }
            '^(ps)?scripts\.ini$'   { "$side script: " + (([regex]::Matches($text, '(?m)^\d+CmdLine=(.*?)\s*$') | ForEach-Object { $_.Groups[1].Value }) -join ', ') }
            '^Services\.xml$'       { "$side service: " + (([regex]::Matches($text, 'serviceName="([^"]+)"') | ForEach-Object { $_.Groups[1].Value }) -join ', ') }
            '^Files\.xml$'          { "$side file copy: " + (([regex]::Matches($text, 'targetPath="([^"]+)"') | ForEach-Object { $_.Groups[1].Value }) -join ', ') }
            '^Groups\.xml$'         { "$side local group or user change" }
            '^Shortcuts\.xml$'      { if ($text -match 'shortcutPath="[^"]*Startup') { "$side shortcut that starts a program at sign-in" } }
            '^Registry\.xml$'       {
                if ($text -match 'CurrentVersion\\(Run|RunOnce|Policies\\Explorer\\Run)|Winlogon|Image File Execution|SilentProcessExit|AppInit_DLLs|Command Processor|name="(ImagePath|ServiceDll)"') { "$side registry key that starts a program" }
                if ($text -match 'Windows Defender[^>]*name="Disable\w+"[^>]*value="0*1"') { "$side setting that switches Defender off" }
                if ($text -match 'WindowsFirewall[^>]*name="EnableFirewall"[^>]*value="0+"') { "$side setting that switches the firewall off" }
            }
            '^Registry\.pol$'       {   # each setting in it is [key;name;type;size;value]
                foreach ($m in [regex]::Matches($text, '(?is)\\CurrentVersion\\(?:Policies\\Explorer\\Run|RunOnce|Run)\0;(?!\*\*)[^\0]*\0;..;..;([^\0]+)')) { "$side start-up program: $($m.Groups[1].Value)" }
                foreach ($m in [regex]::Matches($text, '(?is)\\(?:Winlogon|Image File Execution Options\\[^\0]+|SilentProcessExit\\[^\0]+|CurrentVersion\\Windows|Command Processor|Services\\[^\0]+)\0;(?:Shell|Userinit|Taskman|Debugger|MonitorProcess|AppInit_DLLs|Load|Run|AutoRun|ImagePath|ServiceDll)\0;..;..;([^\0]+)')) { "$side registry key that starts a program: $($m.Groups[1].Value)" }
                if ($text -match '(?s)\\Windows Defender[^\0]*\0;Disable\w+\0;..;..;\x01') { "$side setting that switches Defender off" }
                if ($text -match '(?s)\\WindowsFirewall\\\w+\0;EnableFirewall\0;..;..;\0') { "$side setting that switches the firewall off" }
                $skip = @([regex]::Matches($text, '(?i)\\Windows Defender\\Exclusions\\\w+\0;(?!\*\*)([^\0]+)') | ForEach-Object { $_.Groups[1].Value })
                if ($skip) { "$side list of what Defender must not look at: $($skip -join ', ')" }
            }
            '\.aas$'                { "$side software installation" }
            '^GptTmpl\.inf$'        {
                if ($text -match '(?m)^\[Group Membership\]') { 'group membership' }; if ($text -match '(?m)^\[Service General Setting\]') { 'service settings' }
                foreach ($m in [regex]::Matches($text, "(?m)^((?:$strong)Privilege)\s*=\s*(.+?)\s*$")) {
                    $who = @($m.Groups[2].Value.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ -and $_ -notmatch $normal } | ForEach-Object { Get-Name $_ })
                    if ($who) { "the right $($m.Groups[1].Value) for $($who -join ', ')" }
                }
            }
        }
    })
    if ($no -or -not $files -or $name -eq 'HIDDEN FROM YOU') { $unread += "$name $($policy.Name)" }      # no files at all isn't normal either
    $last  = @($files | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime
    [pscustomobject]@{
        Policy = $name; Changed = @($policy.whenChanged, $last | Where-Object { $_ } | Sort-Object -Descending)[0]; Runs = $runs -join ' | '
        Off = $policy.flags -eq 3; LinkedTo = $links[$policy.Name] -join ' | '; Id = $policy.Name
    }
}
$list | Sort-Object Changed -Descending | Where-Object Runs | Format-List Policy, Changed, Runs, LinkedTo, Off, Id
"$(@($list | Where-Object Runs).Count) of $(@($list).Count) policies run or install something, switch protection off, or change administrators."
if ($afar) { "LINKED TO A POLICY OUTSIDE THIS DOMAIN, which is an attack unless you know it: $($afar -join ' | ')" }
if ($unread) { "NOT READ, so look at these by hand: $($unread -join ', ')" }
"Changed in the last 7 days: $(($list | Where-Object { $_.Changed -gt (Get-Date).AddDays(-7) } | ForEach-Object { $_.Policy }) -join ', ')"
}
