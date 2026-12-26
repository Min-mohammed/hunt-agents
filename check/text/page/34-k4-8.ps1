& {
$ErrorActionPreference = 'Stop'
$everything = @{ includeApplications = @('All') }
$rules = [ordered]@{
    'IR-04 Block agents'                           = @{ applications = $everything; clientApplications = @{ includeAgentIdServicePrincipals = @('All') } }
    'IR-04 Block agents with a user account'       = @{ applications = $everything; users = @{ includeUsers = @('AllAgentIdUsers') } }
    'IR-04 Block people from signing in to agents' = @{ applications = @{ includeApplications = @('AllAgentIdResources') }; users = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') } }
}
foreach ($name in $rules.Keys) {
    $body = @{ displayName = $name; state = 'enabled'; conditions = $rules[$name]; grantControls = @{ operator = 'OR'; builtInControls = @('block') } } | ConvertTo-Json -Depth 8
    $made = Invoke-MgGraphRequest -Method POST -Uri 'https://graph.microsoft.com/beta/identity/conditionalAccess/policies' -ContentType 'application/json' -Body $body -OutputType PSObject
    "$($made.id) $($made.displayName): $($made.state)"
}
}
