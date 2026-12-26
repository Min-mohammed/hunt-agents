$policy = @{
    displayName   = 'IR - Block legacy authentication'
    state         = 'enabledForReportingButNotEnforced'
    conditions    = @{
        users          = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }
        applications   = @{ includeApplications = @('All') }
        clientAppTypes = @('exchangeActiveSync', 'other')
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
}
New-MgIdentityConditionalAccessPolicy -BodyParameter $policy | Select-Object Id, DisplayName, State
