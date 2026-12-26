& {
$Other = '<another controller>'    # a controller that stays on and answers. It takes the new password first
$Run   = $false                    # $false only checks. $true changes this controller's own password twice

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$me = Get-ADDomainController -Identity $env:COMPUTERNAME -Server $env:COMPUTERNAME
$to = Get-ADDomainController -Identity $Other -Server $Other
if ($to.Name -eq $me.Name) { throw 'Name another controller, not the one you are on.' }
if ($to.Domain -ne $me.Domain) { throw "$($to.Name) is in another domain." }
if ($me.IsReadOnly -or $to.IsReadOnly) { throw 'Both have to be writable controllers.' }
$all = @(Get-ADDomainController -Filter * -Server $to.HostName | Where-Object { -not $_.IsReadOnly } | ForEach-Object { $_.HostName })

function Get-Number { foreach ($c in $all) {
    try { $n = (Get-ADObject $me.ComputerObjectDN -Server $c -Properties 'msDS-KeyVersionNumber').'msDS-KeyVersionNumber' } catch { $n = 'NO ANSWER' }
    [pscustomobject]@{ Controller = $c; PasswordNumber = $n }
} }
function Test-Same($Rows) { @($Rows.PasswordNumber | Select-Object -Unique).Count -eq 1 -and $Rows[0].PasswordNumber -ne 'NO ANSWER' }

"What each controller knows about the password of $($me.Name):"
$now = @(Get-Number); $now | Format-Table -AutoSize | Out-String | Write-Host
if (-not (Test-Same $now)) { throw 'They have to agree first, and all of them have to answer. Bring the missing one back, or remove it from the domain.' }
if (-not $Run) { "Practice run. $($me.Name) would get a new password, twice, through $($to.Name)."; return }

# While its KDC is off, this controller asks another one for tickets, and that one knows the new password
Stop-Service KDC
foreach ($round in 1, 2) {
    $before = $now[0].PasswordNumber
    Reset-ComputerMachinePassword -Server $to.HostName
    foreach ($try in 1..12) {
        foreach ($c in $all | Where-Object { $_ -ne $to.HostName }) { try { Sync-ADObject -Object $me.ComputerObjectDN -Source $to.HostName -Destination $c } catch { $problem = "$c`: $($_.Exception.Message)" } }
        $now = @(Get-Number); if ((Test-Same $now) -and $now[0].PasswordNumber -gt $before) { break }
        Start-Sleep -Seconds 5
    }
    $now | Format-Table -AutoSize | Out-String | Write-Host
    # A second change on top of one that hasn't arrived everywhere would cut this controller off from the others
    if (-not (Test-Same $now) -or $now[0].PasswordNumber -le $before) { throw "Change $round has not reached every controller, so this stops here. The KDC service on $($me.Name) stays off until it has. Last error: $problem" }
}
Start-Service KDC
"Done, twice. Restart $($me.Name) now. When it is back, run these five lines on it, as administrator:"
"   klist -li 0x3e7 purge           Windows forgets its old tickets. Without this it may not read its own policies for a while"
"   gpupdate /target:computer       has to say that the update has completed successfully"
"   repadmin /syncall /Ade          fetches what it missed"
"   repadmin /syncall /AdeP         sends the others what they missed. A failure from the restart itself goes away with these two"
"   repadmin /replsummary           has to show no failures"
}
