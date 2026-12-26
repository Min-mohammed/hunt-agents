& {
$ErrorActionPreference = 'Stop'
$bad = Get-MgIdentityConditionalAccessNamedLocation -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Attacker addresses' | Select-Object -First 1
if (-not $bad) { throw 'Run step 1 first.' }
$block = @{ operator = 'and'; builtInControls = @('block') }
$apps  = @{ includeServicePrincipals = @('ServicePrincipalsInMyTenant'); excludeServicePrincipals = @() }

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block apps from attacker addresses'
    state         = 'enabled'
    conditions    = @{
        applications       = @{ includeApplications = @('All') }
        clientApplications = $apps
        locations          = @{ includeLocations = @($bad.Id); excludeLocations = @() }
    }
    grantControls = $block
} | Select-Object Id, DisplayName, State

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block apps at high risk'
    state         = 'enabled'
    conditions    = @{
        applications               = @{ includeApplications = @('All') }
        clientApplications         = $apps
        servicePrincipalRiskLevels = @('high')
    }
    grantControls = $block
} | Select-Object Id, DisplayName, State
}
