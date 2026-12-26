param($Script)
# IIS as it answered in the lab on Windows Server 2022: a site without a pool has no state and can't be stopped, and a name with brackets is an illegal path
$ErrorActionPreference = 'Stop'
$global:iis = @{ Sites = [ordered]@{}; AppPools = [ordered]@{} }
foreach ($p in 'intranet', 'web', 'old [2019]', 'shop2', 'busy') { $global:iis.AppPools[$p] = [pscustomobject]@{ Name = $p; State = 'Started'; autoStart = $true } }
$k = 0; foreach ($s in @('intranet', 'intranet'), @('orphan', 'nopool'), @('old [2019]', 'old [2019]'), @('off before', 'web'), @('shop2', 'shop2'), @('web2', 'web')) { $k++
    $global:iis.Sites[$s[0]] = [pscustomobject]@{ Name = $s[0]; id = $k; State = $(if ($s[0] -eq 'orphan') { $null } elseif ($s[0] -eq 'off before') { 'Stopped' } else { 'Started' }); serverAutoStart = $s[0] -ne 'off before'; applicationPool = $s[1]; bindings = [pscustomobject]@{ Collection = @([pscustomobject]@{ protocol = 'http'; bindingInformation = "*:80:$k" }) } } }
function global:Get-Thing($Path) { if ($Path -match '^IIS:\\(Sites|AppPools)\\(.+)$') { $kind, $name = $Matches[1], $Matches[2]; if ($name -match '[\[\]]') { throw 'Illegal characters in path.' }; $global:iis[$kind][$name] } }
function global:Import-Module { }
function global:Get-Item { param([Parameter(Position = 0)] $Path, $LiteralPath) if ("$LiteralPath" -like 'IIS:*') { $t = Get-Thing "$LiteralPath"; if (-not $t) { throw "Cannot find path '$LiteralPath' because it does not exist." }; $t } else { Microsoft.PowerShell.Management\Get-Item @PSBoundParameters } }
function global:Get-ChildItem { param([Parameter(Position = 0)] $Path) if ("$Path" -eq 'IIS:\Sites') { $global:iis.Sites.Values } else { Microsoft.PowerShell.Management\Get-ChildItem @PSBoundParameters } }
function global:Test-Path { param([Parameter(Position = 0)] $Path, $LiteralPath) if ("$LiteralPath" -like 'IIS:*') { [bool] (Get-Thing "$LiteralPath") } else { Microsoft.PowerShell.Management\Test-Path @PSBoundParameters } }
function global:Set-ItemProperty { param($LiteralPath, $Name, $Value) (Get-Thing $LiteralPath).$Name = $Value }
function global:Get-ItemProperty { param($LiteralPath, $Name) [pscustomobject]@{ Value = (Get-Thing $LiteralPath).$Name } }
function global:Get-WebApplication { param($Site) if ($Site -eq 'intranet') { [pscustomobject]@{ applicationPool = 'busy' } } }
function global:Set-State($Kind, $Name, $To) { if ($Name -match '[\[\]]') { throw 'Illegal characters in path.' }; $t = $global:iis[$Kind][$Name]; if ($Kind -eq 'Sites' -and -not $global:iis.AppPools[$t.applicationPool]) { throw 'The object identifier does not represent a valid object. (Exception from HRESULT: 0x800710D8)' }; if ($Name -in $global:stuck -and $To -eq 'Stopped') { return }; $t.State = $To }
function global:Stop-Website($Name) { Set-State Sites $Name Stopped }
function global:Start-Website($Name) { Set-State Sites $Name Started }
function global:Stop-WebAppPool($Name) { Set-State AppPools $Name Stopped }
function global:Start-WebAppPool($Name) { Set-State AppPools $Name Started }
function global:Get-CimInstance { }
function global:Get-Process { }
Set-Location (New-Item -ItemType Directory ("/tmp/sites-" + [guid]::NewGuid())).FullName
function Run($Action) { $t = (Get-Content $Script -Raw) -replace "(?m)^\`$Action = .*$", "`$Action = '$Action'" -replace '(?m)^if \(\$PSVersionTable.*$', '' -replace '(?m)^if \(-not \(\[Security.*$', ''; "---- $Action"; try { & ([scriptblock]::Create($t)) } catch { "THREW: $($_.Exception.Message)" } }
function State { (($global:iis.Sites.Values | ForEach-Object { "$($_.Name)=$($_.State)/$($_.serverAutoStart)" }) + ($global:iis.AppPools.Values | ForEach-Object { "[$($_.Name)]=$($_.State)/$($_.autoStart)" })) -join ', ' }
$before = State; $before
$global:stuck = @('busy'); Run stop | Out-String -Stream | Where-Object { $_.Trim() }; State
$global:stuck = @(); Run stop | Out-String -Stream | Where-Object { $_ -match '^(FAILED|site|pool|THREW)' }
Run undo | Out-String -Stream | Where-Object { $_.Trim() }; "as before: $((State) -eq $before)"; State
