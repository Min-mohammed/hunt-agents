param($Script)
# A trust with other.test, as three domain controllers see it. One takes a while, one never answers
$ErrorActionPreference = 'Stop'
$global:orders = @(); $global:shut = $false; $global:looks = 0; $global:kind = @{ Direction = 'BiDirectional'; Inside = $false; Forest = $true }
function global:Import-Module { }
function global:Get-Service { }
function global:Get-ADDomain { [pscustomobject]@{ PDCEmulator = 'dc1'; DistinguishedName = 'DC=corp,DC=test' } }
function global:Get-ADDomainController { 'dc1', 'dc2', 'dc3' | ForEach-Object { [pscustomobject]@{ HostName = $_ } } }
function global:Get-ADTrust { param($Filter, $Identity, $Server, $Properties)
    if ($Server -eq 'dc3') { throw 'Unable to contact the server.' }
    $global:looks++; $is = if ($Server -eq 'dc2' -and $global:looks -lt 6) { -not $global:shut } else { $global:shut }
    [pscustomobject]@{ Name = 'other.test'; Direction = $global:kind.Direction; IntraForest = $global:kind.Inside; ForestTransitive = $global:kind.Forest; SelectiveAuthentication = $is; SIDFilteringQuarantined = $false; SIDFilteringForestAware = $false; whenCreated = 'then' } }
function global:Start-Sleep { }
function global:Get-Command { }
function global:Get-Side($Kind) { [pscustomobject]@{ Kind = $Kind } | Add-Member ScriptMethod SetSelectiveAuthenticationStatus { param($Name, $On) $global:orders += "$($this.Kind): $Name -> $On"; $global:shut = $On } -PassThru }
$text = (Get-Content $Script -Raw) -replace '(?m)^if \(\$PSVersionTable.*$', '' -replace "New-Object DirectoryServices\.ActiveDirectory\.DirectoryContext 'DirectoryServer', \`$dc", '1' -replace '\[DirectoryServices\.ActiveDirectory\.Forest\]::GetForest\(\$at\)', "Get-Side forest" -replace '\[DirectoryServices\.ActiveDirectory\.Domain\]::GetDomain\(\$at\)', "Get-Side domain"
if ($text -match 'ActiveDirectory\.(Forest|Domain)\]') { throw 'the stand-in is not in place' }
function Run($Action, $Trust = 'other.test') { $global:orders = @(); $global:looks = 0; "---- $Action $Trust"; $t = $text -replace "(?m)^\`$Action = .*$", "`$Action = '$Action'" -replace "(?m)^\`$Trust  = .*$", "`$Trust  = '$Trust'"; try { & ([scriptblock]::Create($t)) | Out-String -Width 160 -Stream | Where-Object { $_.Trim() } } catch { "THREW: $($_.Exception.Message)" }; "orders: $($global:orders -join ' | ')" }
Run look; Run lock; Run Close; Run remove; Run close other.tset; Run close; Run open
$global:kind.Forest = $false; Run close; $global:kind.Direction = 'Inbound'; Run close; $global:kind = @{ Direction = 'BiDirectional'; Inside = $true; Forest = $false }; Run close
