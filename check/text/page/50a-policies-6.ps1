New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block device code flow'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes      = @('all')
        applications        = @{ includeApplications = @('All') }
        authenticationFlows = @{ transferMethods = 'deviceCodeFlow,authenticationTransfer' }
        users               = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}'); excludeGroups = @() }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
} | Select-Object Id, DisplayName, State
