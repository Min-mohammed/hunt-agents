& {
$Lost = '<lost-controller>'    # the controller that never comes back
$Run  = $false                 # $false only shows what would happen. $true can't be undone

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$me     = Get-ADDomainController -Identity $env:COMPUTERNAME -Server $env:COMPUTERNAME
$here   = $me.HostName
$domain = Get-ADDomain -Server $here
$forest = Get-ADForest -Server $here
$all    = @(Get-ADDomainController -Filter * -Server $here)
$gone   = $all | Where-Object { $_.Name -eq $Lost -or $_.HostName -eq $Lost }
if (-not $gone) { throw "No controller is called $Lost. There are: $($all.Name -join ', ')" }
if ($gone.Name -eq $me.Name) { throw 'You are on that controller. Run this on a clean one.' }
if ($me.IsReadOnly) { throw 'Run this on a writable controller.' }

# A controller doesn't notice that it was removed. If it still answers, people go on signing in to it
foreach ($port in 135, 389, 445, 5985) {
    $c = New-Object Net.Sockets.TcpClient
    try { $open = $c.ConnectAsync($gone.HostName, $port).Wait(3000) } catch { $open = $false } finally { $c.Close() }
    if ($open) { throw "$($gone.Name) still answers on port $port. Cut its network first." }
}
$roles = @(foreach ($r in 'PDCEmulator', 'RIDMaster', 'InfrastructureMaster') { if ($domain.$r -eq $gone.HostName) { $r } }) + @(foreach ($r in 'SchemaMaster', 'DomainNamingMaster') { if ($forest.$r -eq $gone.HostName) { $r } })
$stay  = @($all | Where-Object { $_.Name -ne $gone.Name })

# Two of the roles belong to the whole forest, and being in Domain Admins isn't enough to take those
$mine = @([Security.Principal.WindowsIdentity]::GetCurrent().Groups.Value)
function Get-Group([int] $Number, [string] $Name) { try { (Get-ADGroup "$($domain.DomainSID)-$Number" -Server $here).Name } catch { $Name } }
$need = @(
    if ($roles -contains 'SchemaMaster' -and -not ($mine -match '^S-1-5-21-.*-518$')) { Get-Group 518 'Schema Admins' }
    if ($roles -contains 'DomainNamingMaster' -and -not ($mine -match '^S-1-5-21-.*-519$')) { Get-Group 519 'Enterprise Admins' }
)

# Every name in DNS that leads to it, so that nobody is sent there
function Find-Name {
    if ((Get-Service DNS -ErrorAction SilentlyContinue).Status -ne 'Running') { return }
    foreach ($zone in Get-DnsServerZone | Where-Object { $_.ZoneType -eq 'Primary' -and $_.IsDsIntegrated -and -not $_.IsReverseLookupZone -and $_.ZoneName -ne 'TrustAnchors' }) {
        foreach ($record in Get-DnsServerResourceRecord -ZoneName $zone.ZoneName) {
            $d = $record.RecordData
            $leads = switch ($record.RecordType) { 'A' { "$($d.IPv4Address)" -eq $gone.IPv4Address } 'AAAA' { "$($d.IPv6Address)" -eq $gone.IPv6Address } 'NS' { $d.NameServer -eq "$($gone.HostName)." } 'SRV' { $d.DomainName -eq "$($gone.HostName)." } 'CNAME' { $d.HostNameAlias -eq "$($gone.HostName)." } }
            if ($leads) { [pscustomobject]@{ Zone = $zone.ZoneName; Record = $record } }
        }
    }
}
$names = @(Find-Name)
"$($gone.Name) holds these roles: $(if ($roles) { $roles -join ', ' } else { 'none' })"
"Controllers that stay: $($stay.Name -join ', ')"
if (-not ($stay | Where-Object { $_.IsGlobalCatalog })) { 'NOTE: none of them is a global catalog. Make one, or people can no longer sign in.' }
"Names in DNS that lead to it: $($names.Count)"
if ($need) {
    $say = "Domain Admins isn't enough to take all of these roles. Add your account to $($need -join ' and ') too, sign out, sign in and run this again. Take it out when you're done."
    if ($Run) { throw $say }
    "NOTE: $say"
}
if (-not $Run) { "Practice run. $($me.Name) would take over the roles, and $($gone.Name) would be removed from the domain for good."; return }

if ($roles) {
    "Taking them over. Windows looks for $($gone.Name) again for each role, so this can take ten minutes."
    Move-ADDirectoryServerOperationMasterRole -Identity $me.Name -OperationMasterRole $roles -Server $here -Force -Confirm:$false
}
$member = Get-ADObject -LDAPFilter "(&(objectClass=msDFSR-Member)(msDFSR-ComputerReference=$($gone.ComputerObjectDN)))" -SearchBase "CN=System,$($domain.DistinguishedName)" -Server $here
foreach ($dn in @($member.DistinguishedName) + $gone.ServerObjectDN + $gone.ComputerObjectDN | Where-Object { $_ }) {
    $o = Get-ADObject $dn -Server $here
    Set-ADObject $o -ProtectedFromAccidentalDeletion $false -Server $here
    Remove-ADObject $o -Recursive -Confirm:$false -Server $here
}
foreach ($n in $names) { $n.Record | Remove-DnsServerResourceRecord -ZoneName $n.Zone -Force -ErrorAction SilentlyContinue }      # Windows took some away already. What counts is the second look below
if ($stay.Count -gt 1 -and (Get-Command repadmin -ErrorAction SilentlyContinue)) { repadmin /syncall $here /AdePq | Out-Null }

$domain = Get-ADDomain -Server $here; $forest = Get-ADForest -Server $here
[pscustomobject]@{ PDCEmulator = $domain.PDCEmulator; RIDMaster = $domain.RIDMaster; InfrastructureMaster = $domain.InfrastructureMaster; SchemaMaster = $forest.SchemaMaster; DomainNamingMaster = $forest.DomainNamingMaster } | Format-List
"Controllers now: $((Get-ADDomainController -Filter * -Server $here).Name -join ', ')"
$left = @(Find-Name)
if ($left) { "NOTE: these names in DNS still lead to $($gone.Name), so take them out by hand: $(@($left | ForEach-Object { "$($_.Record.HostName) in $($_.Zone)" }) -join ', ')" }
if ($roles -contains 'PDCEmulator' -and $domain.DNSRoot -eq $forest.RootDomain) { "NOTE: every clock in the forest follows $($me.Name) now. Tell it where to get the time, with the next lines on the page." }
}
