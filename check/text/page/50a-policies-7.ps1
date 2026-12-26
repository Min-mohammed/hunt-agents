& {
$ErrorActionPreference = 'Stop'
$corp = Get-MgIdentityConditionalAccessNamedLocation -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Corporate network' | Select-Object -First 1
if (-not $corp) { throw 'Run step 1 first.' }
New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Security info only from the corporate network'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeUserActions = @('urn:user:registersecurityinfo') }
        users          = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }
        locations      = @{ includeLocations = @('All'); excludeLocations = @($corp.Id) }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
} | Select-Object Id, DisplayName, State
}
