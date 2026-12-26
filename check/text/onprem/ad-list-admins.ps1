& {
# Lists every account that can take over the domain, and saves the list. Changes nothing.
$File = '.\accounts-before.csv'

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if (Test-Path $File) { throw "$File exists already. It is your way back, so move it away before you make a new list." }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$sid    = $domain.DomainSID.Value
$want   = 'sAMAccountName', 'objectSid', 'userAccountControl', 'whenCreated', 'lastLogonTimestamp', 'servicePrincipalName'
$found  = @{}

function Get-Any([string] $Filter, [string[]] $More = @()) { Get-ADObject -LDAPFilter $Filter -Server $dc -Properties ($want + $More) }
function Get-Safe([string] $Path) { $Path -replace '\\', '\5c' -replace '\*', '\2a' -replace '\(', '\28' -replace '\)', '\29' }      # a path, written for a search filter
function Add-Found($Objects, [string] $Why, [string] $Through = '') {
    foreach ($o in $Objects) {
        $id = "$($o.ObjectGUID)"
        if (-not $found.ContainsKey($id)) { $found[$id] = @{ Object = $o; Why = [ordered]@{} } }
        if (-not $found[$id].Why.Contains($Why)) { $found[$id].Why[$Why] = $Why + $Through }
    }
}
function Add-Members($Group, [string] $Why, [string[]] $Except = @()) {
    $todo = New-Object Collections.Queue; $todo.Enqueue($Group); $seen = @{}
    while ($todo.Count) {      # members of members too, however deep
        $g = $todo.Dequeue(); if ($seen["$($g.ObjectGUID)"]) { continue }; $seen["$($g.ObjectGUID)"] = $true
        $through = if ($g.ObjectGUID -ne $Group.ObjectGUID) { ", through $($g.sAMAccountName)" }
        $in = @(Get-Any "(&(|(objectClass=user)(objectClass=group)(objectClass=foreignSecurityPrincipal))(memberOf=$(Get-Safe $g.DistinguishedName)))")
        if ("$($g.objectSid)".StartsWith("$sid-")) { $in += @(Get-Any "(&(objectClass=user)(primaryGroupID=$("$($g.objectSid)".Split('-')[-1])))") }      # a primary group isn't in memberOf
        foreach ($o in $in) { if ($o.ObjectClass -eq 'group') { $todo.Enqueue($o) } elseif ($o.DistinguishedName -notin $Except) { Add-Found $o $Why $through } }
        # Members that the search didn't bring live in another domain of this forest, or somebody hides them. Here they are only known by their path
        $shown = @{}; foreach ($o in $in) { $shown[$o.DistinguishedName] = $true }
        foreach ($path in (Get-ADObject $g.DistinguishedName -Server $dc -Properties member).member) {
            if ($shown[$path]) { continue }
            $place = $path.Substring($path.IndexOf(',DC=') + 1); $name = $path -replace '^CN=(.+?)(?<!\\),.*$', '$1' -replace '\\'
            if ($place -ne $domain.DistinguishedName) { Add-Found ([pscustomobject]@{ ObjectGUID = $path; ObjectClass = 'in another domain'; Name = "$name ($($place -replace '^DC=' -replace ',DC=', '.'))"; DistinguishedName = $path }) $Why $through }
            elseif (-not $(try { (Get-ADObject $path -Server $dc).ObjectClass } catch { })) { Add-Found ([pscustomobject]@{ ObjectGUID = $path; ObjectClass = 'hidden from you'; Name = $name; DistinguishedName = $path }) $Why $through }      # the rest are no accounts, for example mail contacts
        }
    }
}

# 1. The groups that control the domain, by number, because names differ by language and can be changed
$numbers = @('S-1-5-32-544', 'S-1-5-32-548', 'S-1-5-32-549', 'S-1-5-32-550', 'S-1-5-32-551') + (512, 518, 519, 520, 526, 527 | ForEach-Object { "$sid-$_" })
$filter  = '(|(sAMAccountName=DnsAdmins)' + -join ($numbers | ForEach-Object { "(objectSid=$_)" }) + ')'
foreach ($group in Get-Any $filter) { Add-Members $group $group.sAMAccountName }

# 2. Accounts that carry an administrator's number in their history
foreach ($o in Get-Any '(sIDHistory=*)' 'sIDHistory') {
    $o.sIDHistory | Where-Object { "$_" -in $numbers -or "$_" -match '-(500|512|518|519)$' } | ForEach-Object { Add-Found $o "hidden administrator (SID history $_)" }
}

# 3. Accounts that need no group, because they hold a right over the domain, over the template for all administrators (AdminSDHolder) or over a domain controller
$usual  = $numbers + 'S-1-5-18', 'S-1-5-9', 'S-1-5-10', 'S-1-3-0', "$sid-498", "$sid-516"
$any    = '00000000-0000-0000-0000-000000000000'
$copy   = '1131f6ad-9c07-11d1-f79f-00c04fc2dcd2'                                              # copy all passwords
$reset  = '00299570-246d-11d0-a768-00aa006e0529'                                              # set a new password
$member = 'bf9679c0-0de6-11d0-a285-00aa003049e2'                                              # who is in the group
$link   = 'f30e3bbe-9ff0-11d1-b603-0000f80367c1'                                              # which policies count here
$signin = '5b47d60f-6090-40b2-9f37-2a4de88f3063', '00fbf30c-91fe-11d1-aebc-0000f80367c1', 'e48d0154-bcf8-11d1-8702-00c04fb96050'      # a key or a certificate that signs in as this account. The last one is a set of properties
$actas  = '3f78c3e5-f79a-46bd-a0b8-9d18116ddc79', '4c164200-20c0-11d0-a768-00aa006e0529'      # who may act as others on this machine. The last one is a set of properties
$dcs    = @(Get-Any '(&(objectClass=computer)(primaryGroupID=516))' 'dNSHostName', 'msDS-AllowedToActOnBehalfOfOtherIdentity')
$root   = $domain.DistinguishedName
$places = @(
    @{ Path = $root; Owns = 'owns the domain'; Full = 'can copy all passwords'; Rights = @($copy); Writes = @($link); Write = 'can link policies to the domain' }
    @{ Path = "CN=AdminSDHolder,CN=System,$root"; Owns = 'owns the template for administrators'; Full = 'can change every administrator'; Rights = @($reset); Writes = @($member) + $signin }
    @{ Path = $domain.DomainControllersContainer; Owns = 'owns the OU of the domain controllers'; Full = 'can change the domain controllers'; Rights = @(); Writes = @($link) }
    foreach ($c in $dcs) { @{ Path = $c.DistinguishedName; Owns = "owns $($c.Name)"; Full = "can change $($c.Name)"; Rights = @($reset); Writes = $signin + $actas } }
)
$holders = [ordered]@{}
function Add-Holder([string] $Who, [string] $Why) { if ($Who -notin $usual) { if (-not $holders.Contains($Who)) { $holders[$Who] = @() }; if ($Why -notin $holders[$Who]) { $holders[$Who] += $Why } } }
foreach ($p in $places) {
    $sd = try { (Get-ADObject $p.Path -Server $dc -Properties nTSecurityDescriptor).nTSecurityDescriptor } catch { $null }
    if (-not $sd) { Write-Warning "SOMEBODY HIDES who may change $($p.Path). Become its owner with this line, move the list away, and run this again: dsacls '$($p.Path)' /takeownership"; continue }
    Add-Holder $sd.GetOwner([Security.Principal.SecurityIdentifier]).Value $p.Owns
    foreach ($r in $sd.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
        if ($r.AccessControlType -ne 'Allow' -or "$($r.PropagationFlags)" -match 'InheritOnly') { continue }      # the second kind only counts for what is inside
        $who = "$($r.IdentityReference)"; $may = "$($r.ActiveDirectoryRights)"; $on = "$($r.ObjectType)"
        if ($may -match 'GenericAll|WriteDacl|WriteOwner') { Add-Holder $who $p.Full; continue }
        if ($may -match 'ExtendedRight' -and $p.Rights -and $on -in ($p.Rights + $any)) { Add-Holder $who $p.Full }
        if (($may -match 'WriteProperty|GenericWrite' -and $on -in ($p.Writes + $any)) -or ($may -match 'Self' -and $member -in $p.Writes -and $on -in $member, $any)) { Add-Holder $who $(if ($p.Write) { $p.Write } else { $p.Full }) }
    }
}
foreach ($c in $dcs + @(Get-Any "(objectSid=$sid-502)" 'msDS-AllowedToActOnBehalfOfOtherIdentity')) {      # delegation, written down at the controller or at the ticket key
    $let = $c.'msDS-AllowedToActOnBehalfOfOtherIdentity'
    if ($let) { foreach ($r in $let.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) { Add-Holder "$($r.IdentityReference)" "may act as anybody on $($c.Name)" } }
}
foreach ($who in $holders.Keys) {
    $o = Get-Any "(objectSid=$who)"
    if (-not $o) {
        $name = try { (New-Object Security.Principal.SecurityIdentifier $who).Translate([Security.Principal.NTAccount]).Value } catch { 'Somebody' }
        if ($name -eq 'Somebody' -or -not $who.StartsWith("$sid-")) { Write-Warning "$name ($who) $($holders[$who] -join ', '), but isn't in this domain."; continue }
        $o = [pscustomobject]@{ ObjectGUID = $who; ObjectClass = 'hidden from you'; Name = $name; DistinguishedName = $who }
    }
    foreach ($why in $holders[$who]) { if ($o.ObjectClass -eq 'group') { Add-Members $o "$why ($($o.sAMAccountName))" } else { Add-Found $o $why } }
}
$names = @{}      # every name that a controller answers to
foreach ($c in $dcs) { foreach ($n in @($c.Name, $c.dNSHostName) + @($c.servicePrincipalName | ForEach-Object { ($_ -split '[/:]')[1] })) { if ($n) { $names[$n] = $c.Name } } }
foreach ($o in Get-Any '(msDS-AllowedToDelegateTo=*)' 'msDS-AllowedToDelegateTo') {      # delegation, written down at the account itself
    $at = @(foreach ($to in $o.'msDS-AllowedToDelegateTo') { $service, $server, $null = $to -split '[/:]'; if ($service -eq 'krbtgt') { 'krbtgt' } elseif ($server -and $names.ContainsKey($server)) { $names[$server] } }) | Select-Object -Unique
    if ($at) { Add-Found $o "may act as others on $($at -join ', ')" }
}
Add-Found (Get-Any '(&(userAccountControl:1.2.840.113556.1.4.803:=524288)(!(primaryGroupID=516))(!(primaryGroupID=521)))') 'gets the ticket of everybody who connects to it'
Add-Members (Get-Any "(objectSid=$sid-516)") 'counts as a domain controller, but is none' @(Get-ADDomainController -Filter * -Server $dc | ForEach-Object { $_.ComputerObjectDN })

# 4. Service accounts of the newest kind (Windows Server 2025) that stand in for one of these. They get its rights without being in a group
$before = 'msDS-ManagedAccountPrecededByLink'
if (Get-ADObject -LDAPFilter "(lDAPDisplayName=$before)" -SearchBase (Get-ADRootDSE -Server $dc).schemaNamingContext -Server $dc) {
    foreach ($o in Get-Any "($before=*)" $before) {
        $old = @($found.Values) | Where-Object { $_.Object.DistinguishedName -eq $o.$before }
        if ($old) { Add-Found $o "stands in for $($old.Object.sAMAccountName)" }
    }
}

# 5. Accounts that were administrators before. Only to look at
Get-Any '(&(objectClass=user)(adminCount=1))' | Where-Object { -not $found.ContainsKey("$($_.ObjectGUID)") -and "$($_.objectSid)" -ne "$sid-502" } | ForEach-Object { Add-Found $_ 'was an administrator before' }

$list = foreach ($f in $found.Values) {
    $o = $f.Object; $on = -not ($o.userAccountControl -band 2)
    $name = if ($o.sAMAccountName) { $o.sAMAccountName } else { $o.Name }
    if ($o.ObjectClass -eq 'foreignSecurityPrincipal') { try { $name = (New-Object Security.Principal.SecurityIdentifier $name).Translate([Security.Principal.NTAccount]).Value } catch { } }      # its number, if it has no name any more
    $action = if ($o.ObjectClass -in 'foreignSecurityPrincipal', 'in another domain', 'hidden from you') { 'by hand' } elseif ($f.Why.Contains('was an administrator before')) { 'look' } elseif (-not $on) { 'already off' } elseif ($o.ObjectClass -eq 'computer') { 'by hand' } else { 'disable' }
    [pscustomobject]@{
        Action = $action; Name = $name; Kind = $o.ObjectClass; Enabled = $on
        Service = [bool] $o.servicePrincipalName; Why = @($f.Why.Values) -join '; '; Created = $o.whenCreated
        LastSignIn = $(if ($o.lastLogonTimestamp) { [DateTime]::FromFileTime($o.lastLogonTimestamp) }); Path = $o.DistinguishedName; Id = "$($o.ObjectGUID)"; Saved = Get-Date -Format o
    }
}
$list = @($list | Sort-Object Action, Name)
$list | Export-Csv $File -NoTypeInformation -Encoding UTF8
$list | Format-Table Action, Name, Kind, Service, Why, Created, LastSignIn -AutoSize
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
    if ($hidden) { Write-Warning "HIDDEN FROM YOU, so make these visible, move the list away, and run this again: $($hidden -join ' | ')" }
} catch { Write-Warning "I couldn't look for hidden accounts: $($_.Exception.Message)" }
}
