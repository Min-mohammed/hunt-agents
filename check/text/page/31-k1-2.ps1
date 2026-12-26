$policy = @{
    displayName   = 'IR-01 Block all user sign-ins'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeApplications = @('All') }
        users          = @{
            includeUsers = @('All')
            excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}')
            excludeRoles = @('d29b2b05-8046-44ba-8758-1e26182fcf32')   # Directory Synchronization Accounts
        }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
}
New-MgIdentityConditionalAccessPolicy -BodyParameter $policy | Select-Object Id, DisplayName, State
