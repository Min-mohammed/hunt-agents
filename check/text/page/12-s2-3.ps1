Update-MgServicePrincipal -ServicePrincipalId '{{SP_ID}}' -AccountEnabled:$false

# Only if the app is registered in this tenant. Beta API.
Invoke-MgGraphRequest -Method PATCH -Uri "https://graph.microsoft.com/beta/applications(appId='{{APP_ID}}')" -Body @{ isDisabled = $true }
