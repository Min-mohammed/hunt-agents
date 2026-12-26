param($Script)
# Two controllers that don't copy to each other. One account refuses on both. dc2 has to be told directly
$ErrorActionPreference = 'Stop'
$global:refuse = @('MSOL_lab1'); $global:mute = @()
$ids = @{}; foreach ($n in 'MSOL_a', 'MSOL_lab1', 'MSOL_z') { $ids[$n] = "$([guid]::NewGuid())" }
$global:at = @{ dc1 = @{}; dc2 = @{} }; foreach ($d in 'dc1', 'dc2') { foreach ($n in $ids.Keys) { $global:at[$d][$ids[$n]] = [pscustomobject]@{ sAMAccountName = $n; userAccountControl = 512; description = ''; pwdLastSet = 133000000000000000; ObjectGUID = [guid] $ids[$n] } } }
function global:Import-Module { }
function global:Get-Service { }
function global:Get-ADDomain { [pscustomobject]@{ PDCEmulator = 'dc1'; DistinguishedName = 'DC=corp' } }
function global:Get-ADDomainController { param($Filter, $Server) 'dc1', 'dc2' | ForEach-Object { [pscustomobject]@{ HostName = $_; IsReadOnly = $false } } }
function global:Get-ADObject { param($Identity, $LDAPFilter, $Server, $Properties)
    if ($Server -in $global:mute) { throw 'The server is not operational' }
    if ($Identity) { return $global:at[$Server]["$Identity"].PSObject.Copy() }
    $global:at[$Server].Values | Sort-Object sAMAccountName | ForEach-Object { $_.PSObject.Copy() } }
function global:Set-Flag($Identity, $Server, $Off) { if ($Server -in $global:mute) { throw 'The server is not operational' }; $o = $global:at[$Server]["$Identity"]; if ($o.sAMAccountName -in $global:refuse) { throw 'Insufficient access rights to perform the operation' }; $o.userAccountControl = if ($Off) { 514 } else { 512 } }
function global:Disable-ADAccount { param($Identity, $Server) Set-Flag $Identity $Server $true }
function global:Enable-ADAccount { param($Identity, $Server) Set-Flag $Identity $Server $false }
function global:repadmin { }      # it copies nothing here
Set-Location (New-Item -ItemType Directory ("/tmp/link-" + [guid]::NewGuid())).FullName
function Run($Action) { $t = (Get-Content $Script -Raw) -replace "(?m)^\`$Action = .*$", "`$Action = '$Action'" -replace '(?m)^if \(\$PSVersionTable.*$', '' -replace 'AddMinutes\(2\)', 'AddSeconds(4)'; "---- $Action"; try { & ([scriptblock]::Create($t)) } catch { "THREW: $($_.Exception.Message)" } }
function State { ($ids.Keys | Sort-Object | ForEach-Object { $n = $_; "$n=" + (('dc1', 'dc2' | ForEach-Object { if ($global:at[$_][$ids[$n]].userAccountControl -band 2) { 'off' } else { 'on' } }) -join '/') }) -join ', ' }
Run off | Out-String -Stream | Where-Object { $_ -match 'FAILED|dc[12]|THREW|----' }; State
$global:mute = @('dc2'); Remove-Item ./cloud-link-before.csv; Run off | Out-String -Stream | Where-Object { $_ -match 'FAILED|dc[12]|THREW|----' }; $global:mute = @()
