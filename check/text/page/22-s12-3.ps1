& {
$ErrorActionPreference = 'Stop'
$missed = ''
$roles  = @{}; $marks = @{}; Get-MgRoleManagementDirectoryRoleDefinition -All -ErrorAction Stop | ForEach-Object {
    $roles[$_.Id] = $_.DisplayName
    $mark = $_.IsPrivileged; if ($null -eq $mark) { $mark = $_.AdditionalProperties.isPrivileged }   # where it stands depends on the version of the module
    if ($null -ne $mark) { $marks[$_.Id] = if ("$mark" -eq 'True') { 'yes' } else { 'no' } }
}
$rows   = foreach ($kind in 'Active', 'Eligible') {
    try {
        $(if ($kind -eq 'Active') { Get-MgRoleManagementDirectoryRoleAssignment -All -ExpandProperty principal -ErrorAction Stop }
          else { Get-MgRoleManagementDirectoryRoleEligibilitySchedule -All -ExpandProperty principal -ErrorAction Stop }) |
            ForEach-Object { [pscustomobject]@{ Privileged = $(if ($marks[$_.RoleDefinitionId]) { $marks[$_.RoleDefinitionId] } else { 'unknown' }); Role = $roles[$_.RoleDefinitionId]; RoleId = $_.RoleDefinitionId; Kind = $kind; Scope = $_.DirectoryScopeId; Principal = $_.Principal.AdditionalProperties.displayName; Type = $_.Principal.AdditionalProperties.'@odata.type'; PrincipalId = $_.PrincipalId; Id = $_.Id } }
    } catch { if ($kind -eq 'Active') { throw }; $missed = $_.Exception.Message }   # without the active ones there is no list
}
$rows | Sort-Object @{ e = 'Privileged'; Descending = $true }, Role, Kind | Tee-Object -Variable admins | Format-Table Privileged, Role, Kind, Scope, Principal, Type, PrincipalId -AutoSize
$file = '.\privileged-holders.csv'
if (Test-Path $file) { $file = ".\privileged-holders-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv" }   # the first list stays as it was
$admins | Export-Csv $file -NoTypeInformation -ErrorAction Stop; "Saved to $file"
if ($missed) { "NOT COMPLETE: the eligible holders could not be read: $missed" }
}
