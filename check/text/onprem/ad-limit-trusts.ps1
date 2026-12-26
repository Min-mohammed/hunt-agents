& {
$Action = 'look'          # 'look', 'close' or 'open'
$Trust  = 'other.test'    # the domain on the other side

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'close', 'open') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$all    = @(Get-ADTrust -Filter * -Server $dc -Properties *)
if (-not $all) { 'This domain has no trusts.'; return }
if ($Action -ne 'look') {
    $one = $all | Where-Object { $_.Name -eq $Trust }
    if (-not $one) { throw "There is no trust with $Trust." }
    if ($one.IntraForest) { throw "$Trust is in your own forest. Domains in one forest can't be closed off from each other, so contain that domain as well." }
    if ("$($one.Direction)" -eq 'Inbound') { throw "$Trust trusts you and not the other way round, so its accounts can't sign in here. To protect them, they have to close it on their side." }
    $close = $Action -eq 'close'
    $at    = New-Object DirectoryServices.ActiveDirectory.DirectoryContext 'DirectoryServer', $dc
    $here  = if ($one.ForestTransitive) { [DirectoryServices.ActiveDirectory.Forest]::GetForest($at) } else { [DirectoryServices.ActiveDirectory.Domain]::GetDomain($at) }
    $here.SetSelectiveAuthenticationStatus($Trust, $close)      # the same setting as "selective authentication" in the trust's properties
    if (Get-Command repadmin -ErrorAction SilentlyContinue) { repadmin /syncall $dc $domain.DistinguishedName /d /e /P /q | Out-Null } else { 'This machine has no repadmin, so the controllers copy the change in their own time.' }
    $until = (Get-Date).AddMinutes(2)      # most controllers copy the change within seconds
    foreach ($c in Get-ADDomainController -Filter * -Server $dc | ForEach-Object { $_.HostName }) {
        try {
            do { $is = (Get-ADTrust -Identity $Trust -Server $c -Properties SelectiveAuthentication).SelectiveAuthentication } until ($is -eq $close -or (Get-Date) -gt $until -or (Start-Sleep 3))
            "${c}: $(if ($is -ne $close) { 'NOT YET. Look again in a few minutes' } elseif ($is) { 'closed, except where you allow somebody by name' } else { 'open' })"
        } catch { "${c}: NO ANSWER. $($_.Exception.Message)" }
    }
    $all = @(Get-ADTrust -Filter * -Server $dc -Properties *)
}
$all | Format-Table Name, Direction, IntraForest, ForestTransitive, @{ n = 'OnlyWhereAllowed'; e = { $_.SelectiveAuthentication } }, @{ n = 'SidFilter'; e = { $_.SIDFilteringQuarantined -or ($_.ForestTransitive -and -not $_.SIDFilteringForestAware) } }, whenCreated -AutoSize
}
