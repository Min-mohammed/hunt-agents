& {
$ErrorActionPreference = 'Stop'
$names = 'Global Administrator', 'Privileged Role Administrator', 'Privileged Authentication Administrator', 'Security Administrator',
         'Conditional Access Administrator', 'Application Administrator', 'Cloud Application Administrator', 'Hybrid Identity Administrator',
         'Authentication Administrator', 'User Administrator', 'Helpdesk Administrator', 'Password Administrator', 'Billing Administrator',
         'Exchange Administrator', 'SharePoint Administrator', 'Intune Administrator'
$roles = @(Get-MgRoleManagementDirectoryRoleDefinition -All -ErrorAction Stop | Where-Object DisplayName -in $names | ForEach-Object { $_.TemplateId })
"$($roles.Count) of $($names.Count) roles found"
if (-not $roles) { throw 'Stopped. No role was found, so no policy was made.' }

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Phishing-resistant MFA for administrators'
    state         = 'enabledForReportingButNotEnforced'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeApplications = @('All') }
        users          = @{ includeRoles = $roles; excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @(); authenticationStrength = @{ id = '00000000-0000-0000-0000-000000000004' } }
} | Select-Object Id, DisplayName, State
}
