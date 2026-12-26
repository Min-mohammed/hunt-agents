& {
$ErrorActionPreference = 'Stop'
if (Test-Path '.\app-management-policy-before.json') { throw 'app-management-policy-before.json exists already. It is your way back. If the freeze went through, stop here. If it was refused, move the file away and run this again.' }
$uri = 'https://graph.microsoft.com/beta/policies/defaultAppManagementPolicy'
$all = @{ Prefer = 'include-unknown-enum-members' }   # without it, Graph hides which restrictions are in report mode
$saved = Invoke-MgGraphRequest -Method GET -Uri $uri -Headers $all -OutputType Json
$saved | Out-File '.\app-management-policy-before.json'
$none  = @{ customSecurityAttributes = @() }   # nobody is exempt
$since = '2008-01-01T00:00:00Z'
$body = @{
    isEnabled                    = $true
    applicationRestrictions      = @{ passwordCredentials = @(
        @{ restrictionType = 'passwordAddition';     state = 'enabled'; maxLifetime = $null; restrictForAppsCreatedAfterDateTime = $since },
        @{ restrictionType = 'symmetricKeyAddition'; state = 'enabled'; maxLifetime = $null; restrictForAppsCreatedAfterDateTime = $since }) }
    servicePrincipalRestrictions = @{ credentials = @{
        credentialAddition                        = @{ state = 'enabled'; restrictForServicePrincipalsCreatedAfterDateTime = $null; excludeActors = $none; excludePasswordCredentials = $false; excludeKeyCredentials = $false; excludeSaml = $false }
        foreignServicePrincipalCredentialAddition = @{ state = 'enabled'; restrictForServicePrincipalsCreatedAfterDateTime = $null; excludeActors = $none } } }
}
Invoke-MgGraphRequest -Method PATCH -Uri $uri -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 8)
'Freeze sent. This is what the policy says now:'
Invoke-MgGraphRequest -Method GET -Uri $uri -Headers $all -OutputType Json
}
