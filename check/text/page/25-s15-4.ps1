& {
$ErrorActionPreference = 'Stop'
$roles = @{}
Get-MgRoleManagementDirectoryRoleDefinition -All -ErrorAction Stop | ForEach-Object { $roles[$_.Id] = $_.DisplayName }
$found = foreach ($kind in 'Active', 'Eligible') {
    try {
        if ($kind -eq 'Active') { $rows = Get-MgRoleManagementDirectoryRoleAssignment -All -ExpandProperty principal -ErrorAction Stop }
        else { $rows = Get-MgRoleManagementDirectoryRoleEligibilitySchedule -All -ExpandProperty principal -ErrorAction Stop }
    } catch { Write-Warning "$kind roles were NOT checked: $($_.Exception.Message)"; continue }
    foreach ($r in $rows) {
        $p = $r.Principal.AdditionalProperties
        $group = ''
        try {
            if ($p.'@odata.type' -eq '#microsoft.graph.user') {
                $users = Get-MgUser -UserId $r.PrincipalId -Property Id, UserPrincipalName, OnPremisesSyncEnabled -ErrorAction Stop
            } elseif ($p.'@odata.type' -eq '#microsoft.graph.group') {
                $group = $p.displayName
                $users = Get-MgGroupTransitiveMemberAsUser -GroupId $r.PrincipalId -All -Property Id, UserPrincipalName, OnPremisesSyncEnabled -ErrorAction Stop
            } else { continue }
        } catch { Write-Warning "$($r.PrincipalId) was NOT checked: $($_.Exception.Message)"; continue }
        foreach ($u in $users) {
            if ($u.OnPremisesSyncEnabled) {
                [pscustomobject]@{ User = $u.UserPrincipalName; Kind = $kind; Role = $roles[$r.RoleDefinitionId]; ThroughGroup = $group; Scope = $r.DirectoryScopeId; PrincipalId = $r.PrincipalId; RoleId = $r.RoleDefinitionId; Id = $r.Id }
            }
        }
    }
}
$found | Format-List
"$(@($found).Count) found. A warning above means that the list is not complete."
}
