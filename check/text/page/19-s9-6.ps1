& {
$ErrorActionPreference = 'Stop'
$app  = Get-MgApplication -ApplicationId '<app-object-id>' -Property Id, KeyCredentials -ErrorAction Stop
$keep = @($app.KeyCredentials | Where-Object KeyId -ne '<key-id>')
if (-not $app.Id -or $keep.Count -eq @($app.KeyCredentials).Count) { 'Stopped. That app or key ID was not found.' }
elseif ($keep | Where-Object { -not $_.Key }) { 'Stopped. Graph did not return every certificate you want to keep.' }
else { Update-MgApplication -ApplicationId $app.Id -KeyCredentials $keep -ErrorAction Stop; "removed. $($keep.Count) certificates are left" }
}
