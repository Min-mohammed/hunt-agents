$policy = @{
    displayName   = 'IR-09 Block service provider users'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeApplications = @('All') }
        users          = @{ includeGuestsOrExternalUsers = @{
            guestOrExternalUserTypes = 'serviceProvider'
            externalTenants          = @{ '@odata.type' = '#microsoft.graph.conditionalAccessAllExternalTenants'; membershipKind = 'all' } } }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
}
New-MgIdentityConditionalAccessPolicy -BodyParameter $policy | Select-Object Id, DisplayName, State
