& {
$ErrorActionPreference = 'Stop'
if (-not (Test-Path '.\vendor-app-grants-{{SP_ID}}.json')) { throw 'Stopped. Save the grants first.' }
$roles  = @(Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId '{{SP_ID}}' -All -ErrorAction Stop)
$grants = @(Get-MgServicePrincipalOauth2PermissionGrant -ServicePrincipalId '{{SP_ID}}' -All -ErrorAction Stop)
$bad = 0
foreach ($r in $roles) {
    try { Remove-MgServicePrincipalAppRoleAssignedTo -ServicePrincipalId $r.ResourceId -AppRoleAssignmentId $r.Id -ErrorAction Stop }
    catch { $bad++; "FAILED  app permission $($r.Id) on $($r.ResourceDisplayName): $($_.Exception.Message)" }
}
foreach ($g in $grants) {
    try { Remove-MgOauth2PermissionGrant -OAuth2PermissionGrantId $g.Id -ErrorAction Stop }
    catch { $bad++; "FAILED  delegated permission $($g.Id): $($_.Exception.Message)" }
}
if ($bad) { "FAILED: $bad permissions are still there. Run this block again" } else { "Done. $($roles.Count + $grants.Count) permissions removed" }
}
