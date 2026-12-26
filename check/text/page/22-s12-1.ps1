& {
$ErrorActionPreference = 'Stop'
$power = 'RoleManagement.ReadWrite.Directory', 'RoleAssignmentSchedule.ReadWrite.Directory', 'RoleEligibilitySchedule.ReadWrite.Directory', 'AppRoleAssignment.ReadWrite.All',
         'PrivilegedAssignmentSchedule.ReadWrite.AzureADGroup', 'PrivilegedEligibilitySchedule.ReadWrite.AzureADGroup', 'Application.ReadWrite.All'
$graph = Get-MgServicePrincipal -Filter "appId eq '00000003-0000-0000-c000-000000000000'" -ErrorAction Stop
$ids   = @{}; $graph.AppRoles | Where-Object Value -in $power | ForEach-Object { $ids["$($_.Id)"] = $_.Value }
$found = @(Get-MgServicePrincipalAppRoleAssignedTo -ServicePrincipalId $graph.Id -All -ErrorAction Stop | Where-Object { $ids["$($_.AppRoleId)"] })
"$($found.Count) found"
$found |
    Select-Object PrincipalDisplayName, @{ n = 'Permission'; e = { $ids["$($_.AppRoleId)"] } }, PrincipalId, CreatedDateTime | Format-Table -AutoSize
}
