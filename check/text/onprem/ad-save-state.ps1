& {
# Copies who can do what in the domain, and every policy, to a new folder. Changes nothing in the domain.
$Folder = ".\ad-state-$(Get-Date -Format 'yyyyMMdd-HHmmss')"

$ErrorActionPreference = 'Stop'
if (Test-Path $Folder) { throw "$Folder exists already." }
Import-Module ActiveDirectory, GroupPolicy
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$Folder = (New-Item -ItemType Directory $Folder).FullName
function Save-State($Name, [scriptblock] $Read) {
    try { $rows = @(& $Read); $rows | Export-Csv (Join-Path $Folder "$Name.csv") -NoTypeInformation -Encoding UTF8; '{0,6}  {1}' -f $rows.Count, $Name | Write-Host }
    catch { "  NOT READ: $Name. $($_.Exception.Message)" | Write-Host; $script:missed += $Name }
}
function Get-Print($Values) {      # how many there are, and a fingerprint that changes when one of them is swapped
    if ($Values) { $sha = [Security.Cryptography.SHA256]::Create(); "$(@($Values).Count) " + [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes((@($Values | Sort-Object) -join "`n")))).Replace('-', '').Substring(0, 16) }
}
function Get-Time($Value) { if ($Value -gt 0) { [DateTime]::FromFileTimeUtc($Value).ToString('o') } }
$script:missed = @()

Save-State 'users' { Get-ADObject -LDAPFilter '(objectClass=user)' -Server $dc -Properties sAMAccountName, objectSid, userAccountControl, adminCount, sIDHistory, servicePrincipalName, pwdLastSet, lastLogonTimestamp, whenCreated, whenChanged, primaryGroupID, altSecurityIdentities, 'msDS-KeyCredentialLink', 'msDS-AllowedToDelegateTo', 'msDS-AllowedToActOnBehalfOfOtherIdentity' | ForEach-Object {
    [pscustomobject]@{ Name = $_.sAMAccountName; Kind = $_.ObjectClass; Enabled = -not ($_.userAccountControl -band 2); Flags = $_.userAccountControl; AdminCount = $_.adminCount; PrimaryGroup = $_.primaryGroupID; PasswordSet = Get-Time $_.pwdLastSet; LastSignIn = Get-Time $_.lastLogonTimestamp
        Services = $_.servicePrincipalName -join ' '; MayActAsUsersOn = $_.'msDS-AllowedToDelegateTo' -join ' '; MayActAsUsersHere = $_.'msDS-AllowedToActOnBehalfOfOtherIdentity'.Access.IdentityReference -join ' '
        SignInKeys = Get-Print $_.'msDS-KeyCredentialLink'; Certificates = $_.altSecurityIdentities -join ' '; OldSids = $_.sIDHistory -join ' '; Created = $_.whenCreated; Changed = $_.whenChanged; Sid = $_.objectSid; Path = $_.DistinguishedName; Id = $_.ObjectGUID } } }
Save-State 'group-members' { Get-ADObject -LDAPFilter '(&(objectClass=group)(member=*))' -Server $dc -Properties sAMAccountName | ForEach-Object {
    $group = $_      # read each group by itself, because a long member list doesn't arrive whole in one answer
    (Get-ADGroup $group.DistinguishedName -Server $dc -Properties member).member | ForEach-Object { [pscustomobject]@{ Group = $group.sAMAccountName; Member = $_ } } } }
Save-State 'controllers' { Get-ADDomainController -Filter * -Server $dc | Select-Object HostName, IPv4Address, Site, IsReadOnly, IsGlobalCatalog, OperatingSystem, @{ n = 'Roles'; e = { $_.OperationMasterRoles -join ' ' } } }
Save-State 'ticket-keys' { Get-ADUser -LDAPFilter '(sAMAccountName=krbtgt*)' -Server $dc -Properties PasswordLastSet, 'msDS-KeyVersionNumber' | Select-Object SamAccountName, PasswordLastSet, 'msDS-KeyVersionNumber' }
Save-State 'trusts' { Get-ADObject -LDAPFilter '(objectClass=trustedDomain)' -Server $dc -Properties trustPartner, trustDirection, trustType, trustAttributes, whenChanged | Select-Object trustPartner, trustDirection, trustType, trustAttributes, whenChanged }
Save-State 'rights-on-the-domain' { foreach ($path in $domain.DistinguishedName, "CN=AdminSDHolder,CN=System,$($domain.DistinguishedName)") {
    (Get-ADObject $path -Server $dc -Properties nTSecurityDescriptor).nTSecurityDescriptor.Access | Select-Object @{ n = 'On'; e = { $path } }, IdentityReference, AccessControlType, ActiveDirectoryRights, ObjectType, InheritedObjectType, IsInherited } }
Save-State 'policy-links' { foreach ($base in $domain.DistinguishedName, "CN=Sites,$((Get-ADRootDSE -Server $dc).configurationNamingContext)") {
    Get-ADObject -LDAPFilter '(gPLink=*)' -SearchBase $base -Server $dc -Properties gPLink, gPOptions | Select-Object DistinguishedName, gPLink, gPOptions } }
Save-State 'policies' { $to = New-Item -ItemType Directory (Join-Path $Folder 'policies'); Backup-GPO -All -Path $to.FullName -Server $dc | Select-Object DisplayName, GpoId, Id, CreationTime }

$files = @(Get-ChildItem $Folder -Recurse -File -Force)      # first the whole list, or the new file would end up in it
$files | Get-FileHash -Algorithm SHA256 | Select-Object Hash, @{ n = 'File'; e = { $_.Path.Substring($Folder.Length + 1) } } | Export-Csv (Join-Path $Folder 'hashes.csv') -NoTypeInformation -Encoding UTF8
if ($script:missed) { throw "NOT COMPLETE. Not read: $($script:missed -join ', '). The rest is in $Folder" }
"Done. Take $Folder off the network now. It shows an attacker who can do what."
}
