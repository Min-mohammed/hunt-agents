& {
$Id     = '<policy-id>'          # the Id from the list
$Action = 'look'                 # 'look', 'off' or 'on'
$Folder = '.\policy-evidence'    # a copy of the policy is kept here first

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'off', 'on') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$Id     = "{$($Id.Trim(' {}'))}"      # some tools show it without its curly brackets
$policy = Get-ADObject -LDAPFilter "(&(objectClass=groupPolicyContainer)(name=$Id))" -SearchBase "CN=Policies,CN=System,$($domain.DistinguishedName)" -Server $dc -Properties displayName, flags, gPCFileSysPath, whenChanged, nTSecurityDescriptor
if (-not $policy) { throw "There is no policy with the Id $Id, or somebody hides it from you. Copy the Id from the list." }
if ($Id -in '{31B2F340-016D-11D2-945F-00C04FB984F9}', '{6AC1786C-016F-11D2-945F-00C04FB984F9}' -and $Action -eq 'off') { throw "This is one of the two built-in policies. They hold your password rules and the rights on domain controllers, so repair it instead of switching it off." }

$name  = if ($policy.displayName) { $policy.displayName } else { "no name $Id" }
$state = @{ 0 = 'on'; 1 = 'off for users'; 2 = 'off for computers'; 3 = 'off' }
$want  = [int] $policy.flags
if ($Action -eq 'off' -and $want -ne 3) {
    $to   = Join-Path $Folder "$Id-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    $disk = (Get-SmbShare -Name SYSVOL -ErrorAction SilentlyContinue).Path      # on a controller, read from its own disk. That works while the share is closed
    $from = "$(if ($disk) { $disk } else { "\\$dc\SYSVOL" })\$($domain.DNSRoot)\Policies"
    if (-not (Test-Path -LiteralPath $from -ErrorAction SilentlyContinue)) { throw "I can't read the policy files in $from, so nothing was changed. Run this on a domain controller, as administrator." }
    New-Item $to -ItemType Directory -Force | Out-Null
    $policy | Select-Object displayName, Name, flags, whenChanged, gPCFileSysPath, @{ n = 'Owner'; e = { $_.nTSecurityDescriptor.Owner } }, @{ n = 'Rights'; e = { $_.nTSecurityDescriptor.Sddl } } | ConvertTo-Json | Set-Content (Join-Path $to 'policy.json') -Encoding UTF8
    $copied = $true
    if (Test-Path -LiteralPath "$from\$Id") {
        try { Copy-Item -LiteralPath "$from\$Id" -Destination $to -Recurse }
        catch {      # somebody took your rights to these files away. Read them the way a backup program does
            robocopy "$from\$Id" "$to\$Id" /E /B /R:0 /W:0 | Out-Null; $copied = $LASTEXITCODE -lt 8
        }
    } else { "It has no files in your share" }
    if ($copied) { "Copied to $to" } else { "ITS FILES COULDN'T BE COPIED, only its rights and settings, to $to. The files stay where they are: $from\$Id" }
    if ($policy.gPCFileSysPath -and $policy.gPCFileSysPath.TrimEnd('\') -ne "\\$($domain.DNSRoot)\sysvol\$($domain.DNSRoot)\Policies\$Id") { "Machines fetch its files from $($policy.gPCFileSysPath). That isn't your share, so look at that machine too" }
    $want = 3
}
if ($Action -eq 'on') {      # as it was before the copy was made. Half of it may have been off already
    $saved = Get-ChildItem (Join-Path $Folder "$Id-*") -Directory -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if (-not $saved) { "There is no copy of it in $Folder, so all of it is switched on." }
    $want  = if ($saved) { [int] (Get-Content (Join-Path $saved.FullName 'policy.json') -Raw -Encoding UTF8 | ConvertFrom-Json).flags } else { 0 }
}
if ($Action -ne 'look' -and $want -ne $policy.flags) { Set-ADObject $policy -Server $dc -Replace @{ flags = $want } }
foreach ($c in (Get-ADDomainController -Filter * -Server $dc).HostName) {
    try {
        if ($Action -ne 'look' -and $c -ne $dc) { try { Sync-ADObject -Object $policy.DistinguishedName -Source $dc -Destination $c } catch { } }      # what counts is what it says below
        $has = [int] (Get-ADObject $policy.DistinguishedName -Server $c -Properties flags).flags
        "${c}: $name is $($state[$has])$(if ($has -ne $want) { ', NOT YET ' + $state[$want] + '. It follows when this controller has copied the change' })"
    } catch { "${c}: NO ANSWER. $($_.Exception.Message)" }
}
}
