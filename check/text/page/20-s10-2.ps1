$policy = @{
    displayName   = 'IR - Require MFA for all users, all apps, all locations'
    state         = 'enabledForReportingButNotEnforced'
    conditions    = @{
        users        = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}'); excludeRoles = @('d29b2b05-8046-44ba-8758-1e26182fcf32') }
        applications = @{ includeApplications = @('All') }
        clientAppTypes = @('all')
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('mfa') }
}
New-MgIdentityConditionalAccessPolicy -BodyParameter $policy | Select-Object Id, DisplayName, State
