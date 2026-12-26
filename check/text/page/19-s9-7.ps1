& {
$ErrorActionPreference = 'Stop'
$sp   = Get-MgServicePrincipal -ServicePrincipalId '{{SP_ID}}' -Property Id, KeyCredentials -ErrorAction Stop
$keep = @($sp.KeyCredentials | Where-Object KeyId -ne '<key-id>')
if (-not $sp.Id -or $keep.Count -eq @($sp.KeyCredentials).Count) { 'Stopped. That service principal or key ID was not found.' }
elseif ($keep | Where-Object { -not $_.Key }) { 'Stopped. Graph did not return every certificate you want to keep.' }
else { Update-MgServicePrincipal -ServicePrincipalId $sp.Id -KeyCredentials $keep -ErrorAction Stop; "removed. $($keep.Count) certificates are left" }
}
