$few    = '<critical-staff-group-id>'
$ours   = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}')
$block  = @{ operator = 'OR'; builtInControls = @('block') }
New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR-01 Block all user sign-ins except critical staff'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeApplications = @('All') }
        users          = @{ includeUsers = @('All'); excludeUsers = $ours; excludeGroups = @($few); excludeRoles = @('d29b2b05-8046-44ba-8758-1e26182fcf32') }
    }
    grantControls = $block
} | Select-Object Id, DisplayName, State
New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR-01 Critical staff reach Microsoft 365 only'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeApplications = @('All'); excludeApplications = @('Office365') }
        users          = @{ includeGroups = @($few); excludeUsers = $ours }
    }
    grantControls = $block
} | Select-Object Id, DisplayName, State
