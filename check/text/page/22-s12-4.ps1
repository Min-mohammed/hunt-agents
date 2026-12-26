$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}'
foreach ($r in Import-Csv '.\privileged-holders-to-remove.csv') {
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
