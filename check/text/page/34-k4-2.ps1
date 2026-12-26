& {
$ErrorActionPreference = 'Stop'
if (Test-Path '.\authorization-policy-before.json') { throw 'authorization-policy-before.json exists already. It is your way back. If the freeze went through, stop here. If it was refused, move the file away and run this again.' }
$saved = Invoke-MgGraphRequest -Method GET -Uri 'https://graph.microsoft.com/v1.0/policies/authorizationPolicy' -OutputType Json
$saved | Out-File '.\authorization-policy-before.json'
Update-MgPolicyAuthorizationPolicy -ErrorAction Stop -BodyParameter @{
    allowInvitesFrom           = 'none'
    defaultUserRolePermissions = @{
        allowedToCreateApps             = $false
        permissionGrantPoliciesAssigned = @()
    }
}
'Registrations, user consent and invitations are frozen'
}
