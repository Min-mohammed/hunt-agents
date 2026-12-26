& {
# Lists everybody who may change a policy, its files, or where policies are used, apart from the usual administrators. Changes nothing.
$File = '.\policy-editors.csv'      # the whole list is saved here

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$disk   = (Get-SmbShare -Name SYSVOL -ErrorAction SilentlyContinue).Path      # on a controller, read from its own disk. That works while the share is closed
$from   = "$(if ($disk) { $disk } else { "\\$dc\SYSVOL" })\$($domain.DNSRoot)\Policies"
if (-not (Test-Path -LiteralPath $from -ErrorAction SilentlyContinue)) { throw "I can't read the policy files in $from. Run this on a domain controller, as administrator." }
$number = [Security.Principal.SecurityIdentifier]
$usual  = '^S-1-(3-0|5-9|5-18|5-32-544)$|-(512|519)$'      # the owner (looked up on its own), controllers, Windows itself, Administrators, Domain Admins, Enterprise Admins
$rows   = [ordered]@{}; $unread = @()

function Add-Row([string] $Kind, [string] $Where, [string] $Id, [string] $Who, [string] $May) {
    if ($Who -match $usual) { return }
    if (-not $rows.Contains("$Id|$Who")) { $rows["$Id|$Who"] = [pscustomobject]@{ Kind = $Kind; Where = $Where; Who = ''; Is = ''; May = @(); Id = $Id; Number = $Who } }
    if ($May -notin $rows["$Id|$Who"].May) { $rows["$Id|$Who"].May += $May }
}

# 1. The policies themselves, in the directory and on disk. One of the two is enough to misuse a policy
$at = @{ SearchBase = "CN=Policies,CN=System,$($domain.DistinguishedName)"; SearchScope = 'OneLevel'; Server = $dc }
$unread += @(Get-ADObject @at -LDAPFilter '(!(objectClass=top))' | ForEach-Object { "HIDDEN FROM YOU $($_.DistinguishedName -replace '^CN=([^,]+),.*$', '$1')" })
foreach ($p in Get-ADObject @at -LDAPFilter '(objectClass=groupPolicyContainer)' -Properties displayName, nTSecurityDescriptor) {
    $name  = if ($p.displayName) { $p.displayName } else { "no name $($p.Name)" }      # a policy that somebody never finished making
    if (-not $p.nTSecurityDescriptor) { $unread += "$name $($p.Name)"; continue }
    $place = 'policy', $name, $p.Name
    Add-Row @place $p.nTSecurityDescriptor.GetOwner($number).Value 'own it'
    foreach ($r in $p.nTSecurityDescriptor.GetAccessRules($true, $true, $number)) {
        if ("$($r.AccessControlType)" -ne 'Allow' -or "$($r.PropagationFlags)" -match 'InheritOnly') { continue }
        if ([int] $r.ActiveDirectoryRights -band 0x21)    { Add-Row @place $r.IdentityReference.Value 'change it' }
        if ([int] $r.ActiveDirectoryRights -band 0xC0000) { Add-Row @place $r.IdentityReference.Value 'change its rights' }
    }
    $no = $null; $top = "$from\$($p.Name)"
    foreach ($f in @($top) + @(Get-ChildItem -LiteralPath $top -Recurse -Force -ErrorAction SilentlyContinue -ErrorVariable no | ForEach-Object { $_.FullName })) {
        try { $acl = Get-Acl -LiteralPath $f } catch { $no = $true; continue }
        if ($f -eq $top) { Add-Row @place $acl.GetOwner($number).Value 'own its files' }
        foreach ($r in $acl.GetAccessRules($true, $f -eq $top, $number)) {      # below the first folder, only what was given there by hand
            if ("$($r.AccessControlType)" -eq 'Allow' -and [int] $r.FileSystemRights -band 0x500C0006) { Add-Row @place $r.IdentityReference.Value 'change its files' }
        }
    }
    if ($no) { $unread += "$name $($p.Name)" }
}

# 2. The places where a policy can be linked: the domain, its departments and its sites
$link = 'f30e3bbe-9ff0-11d1-b603-0000f80367c1', '00000000-0000-0000-0000-000000000000'      # the attribute gPLink, or every attribute
$here = 'bf967aa5-0de6-11d0-a285-00aa003049e2', '19195a5b-6da0-11d0-afd3-00c04fd930c9', 'bf967ab3-0de6-11d0-a285-00aa003049e2', '00000000-0000-0000-0000-000000000000'      # rights for departments, domains, sites or everything
foreach ($look in @($domain.DistinguishedName, '(|(objectClass=organizationalUnit)(objectClass=domainDNS))'), @("CN=Sites,$((Get-ADRootDSE -Server $dc).configurationNamingContext)", '(objectClass=site)')) {
    foreach ($o in Get-ADObject -SearchBase $look[0] -LDAPFilter $look[1] -Server $dc -Properties nTSecurityDescriptor) {
        if (-not $o.nTSecurityDescriptor) { $unread += $o.DistinguishedName; continue }
        $place = 'link', $o.DistinguishedName, $o.DistinguishedName
        Add-Row @place $o.nTSecurityDescriptor.GetOwner($number).Value 'own it'
        foreach ($r in $o.nTSecurityDescriptor.GetAccessRules($true, $false, $number)) {      # only where the right was given. It goes for everything below, too
            if ("$($r.AccessControlType)" -ne 'Allow' -or "$($r.InheritedObjectType)" -notin $here) { continue }
            if ([int] $r.ActiveDirectoryRights -band 0x20 -and "$($r.ObjectType)" -in $link) { Add-Row @place $r.IdentityReference.Value 'link a policy' }
            if ([int] $r.ActiveDirectoryRights -band 0xC0000) { Add-Row @place $r.IdentityReference.Value 'change its rights' }
        }
    }
}

# Names, and whether it is a person or a group
$names = @{}
foreach ($r in $rows.Values) {
    if (-not $names[$r.Number]) {
        $name = try { (New-Object Security.Principal.SecurityIdentifier $r.Number).Translate([Security.Principal.NTAccount]).Value } catch { "$($r.Number) (deleted, or from another domain)" }
        $names[$r.Number] = $name, "$((Get-ADObject -LDAPFilter "(objectSid=$($r.Number))" -Server $dc | Select-Object -First 1).ObjectClass)"
    }
    $r.Who, $r.Is = $names[$r.Number]; $r.May = $r.May -join ', '
}
$rows.Values | Select-Object Kind, Where, Who, Is, May, Id, Number | Export-Csv $File -NoTypeInformation -Encoding UTF8
$rows.Values | Format-Table Where, Who, Is, May -AutoSize | Out-String -Width 200
"$(@($rows.Values | ForEach-Object { $_.Number } | Select-Object -Unique).Count) accounts or groups, apart from the usual administrators. The list with the Id of each policy is in $File"
if ($unread) { "NOT READ, so look at these by hand: $($unread -join ', ')" }
}
