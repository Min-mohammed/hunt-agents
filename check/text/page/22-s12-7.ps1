& {
$ErrorActionPreference = 'Stop'
$saved = '.\ir-state-<timestamp>'
function Read-Saved($Name) { $text = Get-Content (Join-Path $saved "$Name.json") -Raw -ErrorAction Stop; if ($text) { ($text | ConvertFrom-Json) } }
function Compare-List($Title, $Before, $After) {
    "--- $Title"
    foreach ($p in $After) {
        $old = $Before | Where-Object Id -eq $p.Id
        if (-not $old) { "NEW      $($p.DisplayName) $($p.State)"; continue }
        if ($old.ModifiedDateTime -ne $p.ModifiedDateTime) { "CHANGED  $($p.DisplayName)$(if ($p.State) { " $($old.State) -> $($p.State)" })" }
    }
    $Before | Where-Object { $_ -and $_.Id -notin $After.Id } | ForEach-Object { "DELETED  $($_.DisplayName)" }
}
Compare-List 'Conditional Access policies' @(Read-Saved 'ca-policies') @(Get-MgIdentityConditionalAccessPolicy -All -ErrorAction Stop)
Compare-List 'Named and trusted locations' @(Read-Saved 'ca-named-locations') @(Get-MgIdentityConditionalAccessNamedLocation -All -ErrorAction Stop)
'--- Tenant settings'
$old = Read-Saved 'authorization-policy'; $new = Get-MgPolicyAuthorizationPolicy -ErrorAction Stop
foreach ($k in 'AllowInvitesFrom', 'AllowedToUseSspr', 'AllowEmailVerifiedUsersToJoinOrganization', 'GuestUserRoleId', 'BlockMsolPowerShell') {
    if ("$($old.$k)" -ne "$($new.$k)") { "CHANGED  $k $($old.$k) -> $($new.$k)" }
}
foreach ($k in 'AllowedToCreateApps', 'AllowedToCreateSecurityGroups', 'AllowedToCreateTenants', 'AllowedToReadOtherUsers', 'PermissionGrantPoliciesAssigned') {
    $a = $old.DefaultUserRolePermissions.$k -join ', '; $b = $new.DefaultUserRolePermissions.$k -join ', '
    if ($a -ne $b) { "CHANGED  $k $a -> $b" }
}
}
