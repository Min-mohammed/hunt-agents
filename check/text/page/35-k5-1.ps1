$policy = @{
    displayName   = 'IR-05 Block workload identities'
    state         = 'enabled'
    conditions    = @{
        applications       = @{ includeApplications = @('All') }
        clientApplications = @{ includeServicePrincipals = @('ServicePrincipalsInMyTenant'); excludeServicePrincipals = @() }
        locations          = @{ includeLocations = @('All'); excludeLocations = @() }
    }
    grantControls = @{ operator = 'and'; builtInControls = @('block') }
}
New-MgIdentityConditionalAccessPolicy -BodyParameter $policy | Select-Object Id, DisplayName, State
