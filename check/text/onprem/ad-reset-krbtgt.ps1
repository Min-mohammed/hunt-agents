& {
$Run = $false           # $false only checks. $true resets the password once
$SecondNow = $false     # $true allows the second reset without the wait. Everyone's tickets end at once
$Hours = 10             # the wait between the two. Use your ticket lifetime if it's longer

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$dc     = (Get-ADDomain).PDCEmulator
$krbtgt = (Get-ADUser krbtgt -Server $dc).DistinguishedName
$others = @(Get-ADDomainController -Filter * -Server $dc | Where-Object { -not $_.IsReadOnly -and $_.HostName -ne $dc } | ForEach-Object { $_.HostName })

function Get-Key { foreach ($c in @($dc) + $others) {
    try { $k = Get-ADUser krbtgt -Server $c -Properties PasswordLastSet, 'msDS-KeyVersionNumber'; [pscustomobject]@{ Controller = $c; PasswordSet = $k.PasswordLastSet; KeyVersion = $k.'msDS-KeyVersionNumber' } }
    catch { [pscustomobject]@{ Controller = $c; PasswordSet = $null; KeyVersion = 'NO ANSWER' } }
} }

# Every controller has to answer, and hold the same key, before you change it
$now = @(Get-Key); $now | Format-Table -AutoSize | Out-String | Write-Host
if ('NO ANSWER' -in $now.KeyVersion) { throw 'A controller does not answer. Bring it back, or remove it from the domain, then start again.' }
if (@($now.KeyVersion | Select-Object -Unique).Count -gt 1) { throw 'The controllers hold different keys. The last reset has not reached all of them, so wait and check again.' }
$age = (Get-Date) - $now[0].PasswordSet
'The key is {0:n1} hours old.' -f $age.TotalHours
if ($age.TotalHours -lt $Hours -and -not $SecondNow) { throw "It was reset less than $Hours hours ago. Wait, or set `$SecondNow to `$true if the attacker is still active." }
if (-not $Run) { 'Practice run. Ready to reset.'; return }

# Windows ignores this password and makes its own random one
Set-ADAccountPassword $krbtgt -Server $dc -Reset -NewPassword (ConvertTo-SecureString "Aa1!$([guid]::NewGuid())$([guid]::NewGuid())" -AsPlainText -Force)
foreach ($c in $others) { try { Sync-ADObject -Object $krbtgt -Source $dc -Destination $c } catch { "$c did not take the new key yet: $($_.Exception.Message)" } }
Start-Sleep -Seconds 5
$after = @(Get-Key); $after | Format-Table -AutoSize | Out-String | Write-Host
if (@($after.KeyVersion | Select-Object -Unique).Count -gt 1) { 'NOT DONE: the controllers differ. Run this again as a check until they agree, and only then do the next reset.' } else { "Done. Every controller has key version $($after[0].KeyVersion)." }
}
