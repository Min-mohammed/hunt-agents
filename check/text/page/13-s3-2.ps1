& {
$ErrorActionPreference = 'Stop'
$file = ".\directory-roles-{{SP_ID}}-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"   # a second run gets its own file
$held = @(Get-MgRoleManagementDirectoryRoleAssignment -Filter "principalId eq '{{SP_ID}}'" -ExpandProperty roleDefinition -All -ErrorAction Stop |
    Select-Object Id, PrincipalId, RoleDefinitionId, DirectoryScopeId, @{ n = 'Role'; e = { $_.RoleDefinition.DisplayName } })
if (-not $held) { 'No directory role is assigned directly to this app.'; return }
$held | Export-Csv $file -NoTypeInformation -ErrorAction Stop
"Saved $($held.Count) to $file"
$bad = 0
foreach ($r in $held) {
    try { Remove-MgRoleManagementDirectoryRoleAssignment -UnifiedRoleAssignmentId $r.Id -ErrorAction Stop; "removed $($r.Role) on $($r.DirectoryScopeId)" }
    catch { $bad++; "FAILED  $($r.Role) on $($r.DirectoryScopeId): $($_.Exception.Message)" }
}
if ($bad) { "FAILED: the app still holds $bad roles" } else { "Done. $($held.Count) roles removed" }
}
