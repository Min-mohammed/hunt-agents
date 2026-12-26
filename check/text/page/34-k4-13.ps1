& {
$ErrorActionPreference = 'Stop'
$old  = Get-Content '.\authorization-policy-before.json' -Raw | ConvertFrom-Json
$body = @{
    allowInvitesFrom           = $old.allowInvitesFrom
    defaultUserRolePermissions = @{
        allowedToCreateApps             = $old.defaultUserRolePermissions.allowedToCreateApps
        permissionGrantPoliciesAssigned = @($old.defaultUserRolePermissions.permissionGrantPoliciesAssigned)
    }
}
Invoke-MgGraphRequest -Method PATCH -Uri 'https://graph.microsoft.com/v1.0/policies/authorizationPolicy' -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 6)
'Consent, registration and invitation settings are back'
}
