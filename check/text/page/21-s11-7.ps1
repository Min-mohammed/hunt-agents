& {
$ErrorActionPreference = 'Stop'
$file   = ".\user-grants-{{USER_ID}}-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"
$grants = @(Get-MgUserOauth2PermissionGrant -UserId '{{USER_ID}}' -All -ErrorAction Stop)
if (-not $grants) { 'This user has no app consents.'; return }
$grants | Select-Object Id, ClientId, ConsentType, PrincipalId, ResourceId, Scope | Export-Csv $file -NoTypeInformation -ErrorAction Stop
"Saved $($grants.Count) to $file"
foreach ($g in $grants) {
    try { Remove-MgOauth2PermissionGrant -OAuth2PermissionGrantId $g.Id -ErrorAction Stop; "removed consent for $($g.ClientId): $($g.Scope)" }
    catch { "FAILED $($g.Id): $($_.Exception.Message)" }
}
}
