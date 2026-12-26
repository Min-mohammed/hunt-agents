$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}'
$file = '.\privileged-holders-to-remove.csv'
$split = if ("$(Get-Content $file -TotalCount 1)" -like '*;*') { ';' } else { ',' }      # Excel saves with semicolons in many countries
$rows = @(Import-Csv $file -Delimiter $split | Where-Object PrincipalId)
if (-not $rows) { "No line of $file could be read, so nothing was removed." }
foreach ($r in $rows) {
    $what = "$($r.Kind) $($r.Role) from $($r.Principal) $($r.PrincipalId)"
    if ($r.PrincipalId -in $keep) { "KEPT    $what, an emergency or responder account"; continue }
    try {
        if ($r.Kind -eq 'Active') { Remove-MgRoleManagementDirectoryRoleAssignment -UnifiedRoleAssignmentId $r.Id -ErrorAction Stop }
        else {
            New-MgRoleManagementDirectoryRoleEligibilityScheduleRequest -ErrorAction Stop -BodyParameter @{
                action = 'adminRemove'; principalId = $r.PrincipalId; roleDefinitionId = $r.RoleId; directoryScopeId = $r.Scope; justification = 'Incident response'
            } | Out-Null
        }
        "$(Get-Date -Format o) removed $what"
    } catch { "$(Get-Date -Format o) FAILED  $what : $($_.Exception.Message)" }
}
