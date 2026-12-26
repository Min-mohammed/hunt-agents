& {
$ErrorActionPreference = 'Stop'
$loc = New-MgIdentityConditionalAccessNamedLocation -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    displayName   = 'IR - Attacker addresses'
    isTrusted     = $false
    ipRanges      = @(@{ '@odata.type' = '#microsoft.graph.iPv4CidrRange'; cidrAddress = '{{ATTACKER_IP}}/32' })
} -ErrorAction Stop
$policy = @{
    displayName   = 'IR - Block attacker addresses'
    state         = 'enabled'
    conditions    = @{
        users        = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }
        applications = @{ includeApplications = @('All') }
        locations    = @{ includeLocations = @($loc.Id) }
        clientAppTypes = @('all')
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
}
New-MgIdentityConditionalAccessPolicy -BodyParameter $policy -ErrorAction Stop | Select-Object Id, DisplayName, State
}
