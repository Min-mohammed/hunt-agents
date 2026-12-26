& {
$ErrorActionPreference = 'Stop'
if (-not (Test-Path '.\app-{{APP_ID}}.json')) { throw 'Stopped. app-{{APP_ID}}.json is missing. Record the credentials first, with step 1.' }
# Read everything first. If something can't be read, nothing is removed
$app  = Get-MgApplication -Filter "appId eq '{{APP_ID}}'" -ErrorAction Stop
$fed  = @(if ($app) { Get-MgApplicationFederatedIdentityCredential -ApplicationId $app.Id -All -ErrorAction Stop })
# Credentials can also sit on the service principal, where the app page doesn't show them
$sp   = Get-MgServicePrincipal -ServicePrincipalId '{{SP_ID}}' -ErrorAction Stop
$bad  = 0
if ($app) {
    foreach ($c in $app.PasswordCredentials) {
        try { Remove-MgApplicationPassword -ApplicationId $app.Id -KeyId $c.KeyId -ErrorAction Stop; "removed app secret $($c.KeyId)" }
        catch { $bad++; "FAILED  app secret $($c.KeyId): $_" }
    }
    try { Update-MgApplication -ApplicationId $app.Id -KeyCredentials @() -ErrorAction Stop; "removed $(@($app.KeyCredentials).Count) app certificates" }
    catch { $bad++; "FAILED  app certificates: $_" }
    foreach ($c in $fed) {
        try { Remove-MgApplicationFederatedIdentityCredential -ApplicationId $app.Id -FederatedIdentityCredentialId $c.Id -ErrorAction Stop; "removed federated credential $($c.Name)" }
        catch { $bad++; "FAILED  federated credential $($c.Name): $_" }
    }
} else { 'The app is not registered in this tenant, so only its service principal is cleaned here.' }
foreach ($c in $sp.PasswordCredentials) {
    try { Remove-MgServicePrincipalPassword -ServicePrincipalId $sp.Id -KeyId $c.KeyId -ErrorAction Stop; "removed service principal secret $($c.KeyId)" }
    catch { $bad++; "FAILED  service principal secret $($c.KeyId): $_" }
}
try { Update-MgServicePrincipal -ServicePrincipalId $sp.Id -KeyCredentials @() -ErrorAction Stop; "removed $(@($sp.KeyCredentials).Count) service principal certificates" }
catch { $bad++; "FAILED  service principal certificates: $_" }
if ($bad) { "FAILED: $bad removals were refused, so read the lines above" } else { 'Done. No old credential is left' }
}
