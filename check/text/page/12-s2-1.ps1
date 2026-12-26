& {
$ErrorActionPreference = 'Stop'
    $file = Join-Path (Get-Location) 'app-{{APP_ID}}.json'
    if (Test-Path $file) { throw "$file exists already. Move it away first, so that it isn't overwritten." }
    $app = Get-MgApplication -Filter "appId eq '{{APP_ID}}'" -ErrorAction Stop
    $sp  = Get-MgServicePrincipal -Filter "appId eq '{{APP_ID}}'" -ErrorAction Stop
    if (-not $sp) { throw 'No service principal has this app ID. Check the ID. Nothing was saved.' }
    $save = [ordered]@{
        RegisteredHere = [bool] $app
        SpSecrets      = @($sp.PasswordCredentials | Select-Object KeyId, DisplayName, StartDateTime, EndDateTime)
        SpCertificates = @($sp.KeyCredentials      | Select-Object KeyId, DisplayName, Type, StartDateTime, EndDateTime)
        SpOwners       = @(Get-MgServicePrincipalOwner -ServicePrincipalId $sp.Id -All -ErrorAction Stop | Select-Object Id)
        AppRoles       = @(Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $sp.Id -All -ErrorAction Stop)
        Delegated      = @(Get-MgServicePrincipalOauth2PermissionGrant -ServicePrincipalId $sp.Id -All -ErrorAction Stop)
    }
    if ($app) {
        $save.AppSecrets      = @($app.PasswordCredentials | Select-Object KeyId, DisplayName, StartDateTime, EndDateTime)
        $save.AppCertificates = @($app.KeyCredentials      | Select-Object KeyId, DisplayName, Type, StartDateTime, EndDateTime)
        $save.Federated       = @(Get-MgApplicationFederatedIdentityCredential -ApplicationId $app.Id -All -ErrorAction Stop)
        $save.AppOwners       = @(Get-MgApplicationOwner -ApplicationId $app.Id -All -ErrorAction Stop | Select-Object Id)
    }
    $save | ConvertTo-Json -Depth 8 | Out-File $file -NoClobber -ErrorAction Stop
    "Saved in $file"
    if (-not $app) { 'The app isn''t registered in this tenant, so its own secrets and owners are not in the file.' }
}
