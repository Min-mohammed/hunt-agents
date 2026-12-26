& {
$ErrorActionPreference = 'Stop'
$p = Get-MgIdentityConditionalAccessPolicy -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Block users at high risk' | Select-Object -First 1
if (-not $p) { throw 'No policy has the name IR - Block users at high risk, so nothing was changed.' }
Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $p.Id -BodyParameter @{
    displayName     = 'Password change at high user risk'
    grantControls   = @{ operator = 'AND'; builtInControls = @('mfa', 'passwordChange') }
    sessionControls = @{ signInFrequency = @{ isEnabled = $true; authenticationType = 'primaryAndSecondaryAuthentication'; frequencyInterval = 'everyTime' } }
} -ErrorAction Stop
"changed $($p.DisplayName)"
}
