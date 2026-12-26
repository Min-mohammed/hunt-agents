& {
$ErrorActionPreference = 'Stop'
$old  = Get-Content '.\app-management-policy-before.json' -Raw | ConvertFrom-Json
$app  = $old.applicationRestrictions
if (-not $app) { $app = [pscustomobject]@{} }
$sp   = $old.servicePrincipalRestrictions
if (-not $sp) { $sp = [pscustomobject]@{} }
if (-not $sp.credentials) { $sp | Add-Member -NotePropertyName credentials -NotePropertyValue ([pscustomobject]@{}) -Force }
# Graph keeps what a request leaves out. So if a block wasn't in the saved copy, say that it is off
if (-not $app.passwordCredentials) { $app | Add-Member -NotePropertyName passwordCredentials -NotePropertyValue @() -Force }
if (-not $sp.credentials.credentialAddition) { $sp.credentials | Add-Member -NotePropertyName credentialAddition -NotePropertyValue ([pscustomobject]@{ state = 'disabled' }) -Force }
$uri  = 'https://graph.microsoft.com/beta/policies/defaultAppManagementPolicy'
$body = @{ isEnabled = $old.isEnabled; applicationRestrictions = $app; servicePrincipalRestrictions = $sp }
# isStateSetByMicrosoft is read-only, so take it out everywhere
function Remove-ReadOnly($Part) {
    if ($Part -is [System.Management.Automation.PSCustomObject]) { $Part.PSObject.Properties.Remove('isStateSetByMicrosoft'); foreach ($one in @($Part.PSObject.Properties)) { Remove-ReadOnly $one.Value } }
    elseif ($Part -is [array]) { foreach ($one in $Part) { Remove-ReadOnly $one } }
}
Remove-ReadOnly $app
Remove-ReadOnly $sp
Invoke-MgGraphRequest -Method PATCH -Uri $uri -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 10)
'Credential settings sent. This is what the policy says now:'
Invoke-MgGraphRequest -Method GET -Uri $uri -Headers @{ Prefer = 'include-unknown-enum-members' } -OutputType Json
}
