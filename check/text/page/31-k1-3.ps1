& {
$ErrorActionPreference = 'Stop'
$place = New-MgIdentityConditionalAccessNamedLocation -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    displayName   = 'IR trusted egress'
    isTrusted     = $false
    ipRanges      = @(@{ '@odata.type' = '#microsoft.graph.iPv4CidrRange'; cidrAddress = '{{IR_EGRESS}}' })
} -ErrorAction Stop
$policy = @{
    displayName   = 'IR-01 Block sign-ins outside the response network'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeApplications = @('All') }
        users          = @{
            includeUsers = @('All')
            excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}')
            excludeRoles = @('d29b2b05-8046-44ba-8758-1e26182fcf32')
        }
        locations      = @{ includeLocations = @('All'); excludeLocations = @($place.Id) }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
}
New-MgIdentityConditionalAccessPolicy -BodyParameter $policy -ErrorAction Stop | Select-Object Id, DisplayName, State
}
