param($Script)
# The readiness check in a company with one domain and with two, for four kinds of people
$ErrorActionPreference = 'Stop'
function global:Get-Service { }
function global:Get-Module { 'ActiveDirectory', 'GroupPolicy' | ForEach-Object { [pscustomobject]@{ Name = $_ } } }
function global:Get-Command { }
function global:Import-Module { }
function global:Get-ADDomain { [pscustomobject]@{ PDCEmulator = 'dc1.corp.test'; DistinguishedName = 'DC=corp,DC=test'; DNSRoot = 'corp.test'; DomainSID = [pscustomobject]@{ Value = 'S-1-5-21-1-2-3' } | Add-Member ScriptMethod ToString { $this.Value } -Force -PassThru } }
function global:Get-ADForest { [pscustomobject]@{ RootDomain = 'corp.test'; Domains = $global:domains } }
function global:Get-ADObject { param([Parameter(Position = 0)] $Identity, $LDAPFilter, $SearchBase, $SearchScope, $Server, $Properties) if ($Properties) { [pscustomobject]@{ tokenGroups = $global:in } } else { [pscustomobject]@{ DistinguishedName = 'CN=me' } } }
function global:Get-ADDomainController { 'dc1.corp.test', 'dc2.corp.test' | ForEach-Object { [pscustomobject]@{ HostName = $_; IsReadOnly = $false } } }
function global:Get-ADReplicationPartnerMetadata { [pscustomobject]@{ ConsecutiveReplicationFailures = 0 } }
function global:Invoke-Command { 1 }
function global:Test-Path { $true }
$t = (Get-Content $Script -Raw) -replace '(?m)^if \(\$PSVersionTable.*$', '' -replace '\[Security\.Principal\.WindowsIdentity\]::GetCurrent\(\)', '[pscustomobject]@{ Name = "CORP\me"; User = [pscustomobject]@{ Value = "S-1-5-21-1-2-3-1105" } }' -replace '\(\[Security\.Principal\.WindowsPrincipal\] \$who\)\.IsInRole\(\[Security\.Principal\.WindowsBuiltInRole\]::Administrator\)', '$true'
foreach ($global:domains in @(, 'corp.test'), @('corp.test', 'sub.corp.test')) { foreach ($global:in in @(, 'S-1-5-21-1-2-3-512'), @('S-1-5-21-1-2-3-512', 'S-1-5-21-1-2-3-519'), @(, 'S-1-5-21-1-2-3-519'), @(, 'S-1-5-21-1-2-3-513')) {
    "---- $($global:domains.Count) domains, member of $($global:in -replace '^.*-')"; try { & ([scriptblock]::Create($t)) | Out-String -Width 200 -Stream | Where-Object { $_ -match 'CORP.me|enterprise|This forest|controllers' } } catch { "THREW: $($_.Exception.Message)" } } }
