& {
$ErrorActionPreference = 'Stop'
$file = ".\k6-eligible-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"
$rows = @(Get-AzRoleEligibilitySchedule -Scope '/subscriptions/{{SUB_ID}}' -ErrorAction Stop |
    Select-Object PrincipalDisplayName, PrincipalId, RoleDefinitionDisplayName, RoleDefinitionId, Scope, EndDateTime)
$rows | Export-Csv $file -NoTypeInformation
$rows | Format-List
"$($rows.Count) eligible assignments, saved in $file"
}
