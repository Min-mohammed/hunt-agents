& {
$ErrorActionPreference = 'Stop'
$sp = Get-MgServicePrincipal -Filter "appId eq '{{APP_ID}}'" -ErrorAction Stop
if (-not $sp) { throw 'No service principal has this app ID, so nothing was disabled. Check the ID.' }
$sp | Select-Object Id, DisplayName, AppId, AppOwnerOrganizationId, AccountEnabled
Update-MgServicePrincipal -ServicePrincipalId $sp.Id -AccountEnabled:$false -ErrorAction Stop
"disabled $($sp.DisplayName)"
}
