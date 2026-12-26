& {
$ErrorActionPreference = 'Stop'
Connect-MgGraph -TenantId '{{TENANT_ID}}' -Scopes 'DeviceManagementRBAC.Read.All', 'DeviceManagementApps.Read.All' -NoWelcome
$base = 'https://graph.microsoft.com/v1.0/deviceManagement/roleAssignments'
$defs = 'https://graph.microsoft.com/v1.0/deviceManagement/roleDefinitions'
function Get-Every($Uri) { while ($Uri) { $page = Invoke-MgGraphRequest -Method GET -Uri $Uri -OutputType PSObject -ErrorAction Stop; $page.value; $Uri = $page.'@odata.nextLink' } }
$members = @{}; Get-Every $base | ForEach-Object { $members[$_.id] = $_.members -join ', ' }
Get-Every $defs | ForEach-Object {
    $role = $_
    Get-Every "$defs/$($role.id)/roleAssignments" | Select-Object @{ n = 'role'; e = { $role.displayName } }, @{ n = 'builtIn'; e = { $role.isBuiltIn } }, @{ n = 'assignment'; e = { $_.displayName } }, @{ n = 'members'; e = { $members[$_.id] } }, id
} | Format-List

$since = '2026-12-01T00:00:00Z'
$next  = "https://graph.microsoft.com/v1.0/deviceManagement/auditEvents?`$filter=activityDateTime gt $since"
$rows  = while ($next) { $page = Invoke-MgGraphRequest -Method GET -Uri $next -OutputType PSObject -ErrorAction Stop; $page.value; $next = $page.'@odata.nextLink' }
$rows | Sort-Object activityDateTime | Select-Object activityDateTime, activityType, componentName, activityResult,
    @{ n = 'who'; e = { if ($_.actor.userPrincipalName) { $_.actor.userPrincipalName } else { $_.actor.applicationDisplayName } } }, @{ n = 'what'; e = { $_.resources.displayName -join ', ' } } |
    Export-Csv '.\intune-changes.csv' -NoTypeInformation
"$(@($rows).Count) changes saved"
}
