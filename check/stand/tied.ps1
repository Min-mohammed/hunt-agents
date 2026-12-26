param($Script)
$ErrorActionPreference = 'Stop'
$global:dir = @{}; $global:refuse = @('user023')
foreach ($n in 'user022', 'user023', 'user024') { $g = [guid]::NewGuid(); $global:dir["$g"] = [pscustomobject]@{ ObjectGUID = $g; sAMAccountName = $n; DistinguishedName = "CN=$n,DC=corp"; ObjectClass = 'user'; primaryGroupID = 513; 'msDS-KeyCredentialLink' = @("B:key-$n"); altSecurityIdentities = @("X509:<SKI>$n", "Kerberos:$n@EVIL") } }
function global:Copy-Obj($o) { $x = $o.PSObject.Copy(); $x }
function global:Import-Module { }
function global:Get-Service { }
function global:Get-ADDomain { [pscustomobject]@{ PDCEmulator = 'dc1'; DomainSID = 'S-1-5-21-1-2-3'; DistinguishedName = 'DC=corp' } }
function global:Get-ADDomainController { param($Filter, $Server) 'dc1', 'dc2' | ForEach-Object { [pscustomobject]@{ HostName = $_ } } }
function global:Get-ADObject { param([Parameter(Position = 0)] $Identity, $LDAPFilter, $Server, $Properties)
    if ($Identity) { return (Copy-Obj $global:dir["$Identity"]) }
    if ($LDAPFilter -match '^\(sAMAccountName=(.+)\)$') { $n = $Matches[1]; $global:dir.Values | Where-Object { $_.sAMAccountName -eq $n } | ForEach-Object { Copy-Obj $_ }; return }
    if ($LDAPFilter -match '^\(objectGUID=(.+)\)$') { $b = [byte[]] ($Matches[1].Trim('\').Split('\') | ForEach-Object { [Convert]::ToByte($_, 16) }); $g = "$([guid] $b)"; if ($global:dir[$g]) { Copy-Obj $global:dir[$g] }; return }
    throw "filter $LDAPFilter" }
function global:Set-ADObject { param([Parameter(Position = 0)] $Identity, $Clear, $Add, $Server)
    $o = $global:dir["$Identity"]; if ($o.sAMAccountName -in $global:refuse) { throw 'Access is denied' }
    foreach ($f in $Clear) { $o.$f = @() }; if ($Add) { foreach ($f in $Add.Keys) { $o.$f = @($o.$f) + @($Add[$f]) } } }
function global:Sync-ADObject { }
Set-Location (New-Item -ItemType Directory ("/tmp/tied-" + [guid]::NewGuid())).FullName
function Run($Action, $Who) { $t = (Get-Content $Script -Raw) -replace "(?m)^\`$Action = .*$", "`$Action = '$Action'" -replace "(?m)^\`$Who    = .*$", "`$Who = $Who" -replace '(?m)^if \(\$PSVersionTable.*$', '' -replace 'AddMinutes\(1\)', 'AddSeconds(4)'; "---- $Action"; & ([scriptblock]::Create($t)) *>&1 | ForEach-Object { "$_" } }
Run remove "'user022', 'user023', 'user024'"
'left: ' + (($global:dir.Values | Sort-Object sAMAccountName | ForEach-Object { "$($_.sAMAccountName)=$(@($_.'msDS-KeyCredentialLink').Count)+$(@($_.altSecurityIdentities).Count)" }) -join ', ')
$global:refuse = @('user022')
Run undo "''"
'left: ' + (($global:dir.Values | Sort-Object sAMAccountName | ForEach-Object { "$($_.sAMAccountName)=$(@($_.'msDS-KeyCredentialLink').Count)+$(@($_.altSecurityIdentities).Count)" }) -join ', ')
$global:refuse = @(); Run undo "''"
'left: ' + (($global:dir.Values | Sort-Object sAMAccountName | ForEach-Object { "$($_.sAMAccountName)=$(@($_.'msDS-KeyCredentialLink').Count)+$(@($_.altSecurityIdentities).Count)" }) -join ', ')
