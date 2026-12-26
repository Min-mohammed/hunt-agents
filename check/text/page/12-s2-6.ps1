Invoke-MgGraphRequest -Method PATCH -Uri "https://graph.microsoft.com/beta/applications(appId='{{APP_ID}}')" -Body @{ isDisabled = $false }
Update-MgServicePrincipal -ServicePrincipalId '{{SP_ID}}' -AccountEnabled:$true
