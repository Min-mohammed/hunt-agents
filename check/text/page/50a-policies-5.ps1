$who = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName     = 'IR - MFA every time for risky sign-ins'
    state           = 'enabled'
    conditions      = @{ clientAppTypes = @('all'); applications = @{ includeApplications = @('All') }; users = $who; signInRiskLevels = @('medium', 'high') }
    grantControls   = @{ operator = 'OR'; builtInControls = @('mfa') }
    sessionControls = @{ signInFrequency = @{ isEnabled = $true; authenticationType = 'primaryAndSecondaryAuthentication'; frequencyInterval = 'everyTime' } }
} | Select-Object Id, DisplayName, State

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block users at high risk'
    state         = 'enabled'
    conditions    = @{ clientAppTypes = @('all'); applications = @{ includeApplications = @('All') }; users = $who; userRiskLevels = @('high') }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
} | Select-Object Id, DisplayName, State
