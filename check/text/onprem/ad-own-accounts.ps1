& {
$Names = 'ir-admin', 'ir-glass'    # one for you, one for an emergency. Names that nobody has used before

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$admins = "$($domain.DomainSID)-512"            # Domain Admins, by number, because its name differs by language
foreach ($name in $Names) { if (Get-ADObject -LDAPFilter "(sAMAccountName=$name)" -Server $dc) { throw "$name exists already. Choose another name, or reset its password twice if it is yours." } }
foreach ($name in $Names) {
    New-ADUser $name -AccountNotDelegated $true -Server $dc      # stays off until it has a password
    while ($true) {
        try { Set-ADAccountPassword $name -Reset -NewPassword (Read-Host "New password for $name" -AsSecureString) -Server $dc; break }
        catch { "Not accepted: $($_.Exception.Message)" }
    }
    Enable-ADAccount $name -Server $dc
    Add-ADGroupMember $admins $name -Server $dc
}
if (Get-Command repadmin -ErrorAction SilentlyContinue) { repadmin /syncall $dc $domain.DistinguishedName /d /e /P /q | Out-Null } else { 'This machine has no repadmin, so the controllers copy the change in their own time.' }
$until = (Get-Date).AddMinutes(2)      # most controllers copy the change within seconds
foreach ($c in (Get-ADDomainController -Filter * -Server $dc).HostName) { foreach ($name in $Names) {
    do {
        $how = try { $u = Get-ADUser $name -Properties memberOf -Server $c; if ($u.Enabled -and (Get-ADGroup $admins -Server $c).DistinguishedName -in $u.memberOf) { 'ready' } else { 'NOT READY' } } catch { 'NOT READY. Not there yet, or no answer' }
    } until ($how -eq 'ready' -or (Get-Date) -gt $until -or (Start-Sleep 3))
    [pscustomobject]@{ Name = $name; Controller = $c; State = $how }
} }
}
