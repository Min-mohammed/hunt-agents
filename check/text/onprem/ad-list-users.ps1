& {
# Lists every account that is switched on in the domain, administrators first, and saves the list. Changes nothing.
$File = '.\everyone-before.csv'

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if (Test-Path $File) { throw "$File exists already. It is your way back, so move it away before you make a new list." }
Import-Module ActiveDirectory
$dc   = (Get-ADDomain).PDCEmulator
$on   = '(&(sAMAccountType=805306368)(!(userAccountControl:1.2.840.113556.1.4.803:=2)))'      # people and service accounts, but not the accounts that hold a trust
$list = @(Get-ADObject -LDAPFilter $on -Server $dc -Properties sAMAccountName, adminCount, whenCreated, lastLogonTimestamp, servicePrincipalName | ForEach-Object {
    [pscustomobject]@{
        Action = 'disable'; Name = $_.sAMAccountName; Kind = $_.ObjectClass; Enabled = $true
        Service = [bool] $_.servicePrincipalName; Why = $(if ($_.adminCount -eq 1) { 'administrator, now or before' } else { 'user' }); Created = $_.whenCreated
        LastSignIn = $(if ($_.lastLogonTimestamp) { [DateTime]::FromFileTime($_.lastLogonTimestamp) }); Path = $_.DistinguishedName; Id = "$($_.ObjectGUID)"; Saved = Get-Date -Format o
    }
} | Sort-Object Why, Name)
$list | Export-Csv $File -NoTypeInformation -Encoding UTF8
$list | Group-Object Why, Service | Format-Table Count, Name -AutoSize
"$($list.Count) accounts saved to $((Get-Item -LiteralPath $File).FullName), read from $dc"

# What somebody hides from administrators. A hidden account works like any other, and nobody can switch it off before it is visible again
try {
    $me     = [Security.Principal.WindowsIdentity]::GetCurrent()
    $mine   = @($me.User.Value) + @($me.Groups | ForEach-Object { $_.Value })
    $hidden = @(Get-ADObject -LDAPFilter '(!(objectClass=top))' -Server $dc | ForEach-Object { $_.DistinguishedName })
    foreach ($o in Get-ADObject -LDAPFilter '(|(objectClass=organizationalUnit)(objectClass=container)(objectClass=builtinDomain)(objectClass=lostAndFound))' -Server $dc -Properties nTSecurityDescriptor) {
        $see = $false      # may you list what is inside?
        if ($o.nTSecurityDescriptor) {
            foreach ($r in $o.nTSecurityDescriptor.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
                if (-not ([int] $r.ActiveDirectoryRights -band 4) -or "$($r.PropagationFlags)" -match 'InheritOnly' -or "$($r.IdentityReference)" -notin $mine) { continue }
                $see = "$($r.AccessControlType)" -eq 'Allow'; if (-not $see) { break }
            }
        }
        if ($see -or (Get-ADObject -LDAPFilter '(objectClass=*)' -SearchBase $o.DistinguishedName -SearchScope OneLevel -ResultSetSize 1 -Server $dc)) { continue }
        $hidden += "everything in $($o.DistinguishedName)"
    }
    if ($hidden) { Write-Warning "HIDDEN FROM YOU, so not on this list. Make these visible, move the list away, and run this again: $($hidden -join ' | ')" }
} catch { Write-Warning "I couldn't look for hidden accounts: $($_.Exception.Message)" }
}
