# A small pretend tenant in memory, for testing the containment scripts without a real one.
# Everything is $global: because a script that is called sees its own variables first.
# It stands in for the two commands the scripts use to talk to Microsoft, and remembers every call.
$global:Calls = [System.Collections.Generic.List[object]]::new()
$global:Sub = 'aaaaaaaa-0000-4000-8000-000000000001'; $rg = "/subscriptions/$sub/resourceGroups/rg-app"
function Read-Json([string] $Json) { ($Json.Replace('$rg', $rg).Replace('$sub', $sub) | ConvertFrom-Json) }     # in brackets, because 5.1 hands a list over in one piece otherwise
$global:People = Read-Json @'
[{"id":"11111111-1111-4111-8111-000000000001","userPrincipalName":"dana@contoso.com","mail":"dana.reyes@contoso.com","accountEnabled":true,"userType":"Member"},
 {"id":"11111111-1111-4111-8111-000000000002","userPrincipalName":"sam.o'neil@contoso.com","accountEnabled":true,"userType":"Member","onPremisesSyncEnabled":true,"onPremisesSecurityIdentifier":"S-1-5-21-1-2-3-1104","onPremisesDomainName":"corp.contoso.com"},
 {"id":"11111111-1111-4111-8111-000000000003","userPrincipalName":"kim_partner.com#EXT#@contoso.onmicrosoft.com","accountEnabled":true,"userType":"Guest"},
 {"id":"11111111-1111-4111-8111-000000000004","userPrincipalName":"left@contoso.com","accountEnabled":false,"userType":"Member"},
 {"id":"99999999-9999-4999-8999-000000000001","userPrincipalName":"emergency1@contoso.com","accountEnabled":true,"userType":"Member"},
 {"id":"99999999-9999-4999-8999-000000000009","userPrincipalName":"me@contoso.com","accountEnabled":true,"userType":"Member"}]
'@
$global:Devices = Read-Json '[{"id":"dddddddd-0000-4000-8000-000000000001","displayName":"DANA-LAPTOP","accountEnabled":true},{"id":"dddddddd-0000-4000-8000-000000000002","displayName":"OLD","accountEnabled":false}]'
$global:Sps = Read-Json @'
[{"id":"22222222-2222-4222-8222-000000000001","appId":"33333333-3333-4333-8333-000000000001","displayName":"contoso-deploy","accountEnabled":true,"servicePrincipalType":"Application","appOwnerOrganizationId":"aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa","passwordCredentials":[],"keyCredentials":[]},
 {"id":"22222222-2222-4222-8222-000000000002","appId":"33333333-3333-4333-8333-000000000002","displayName":"Vendor backup","accountEnabled":true,"servicePrincipalType":"Application","appOwnerOrganizationId":"bbbbbbbb-1111-4111-8111-aaaaaaaaaaaa","passwordCredentials":[{"keyId":"55555555-0000-4000-8000-000000000009"}],"keyCredentials":[]},
 {"id":"22222222-2222-4222-8222-000000000003","appId":"00000003-0000-0000-c000-000000000000","displayName":"Microsoft Graph","accountEnabled":true,"servicePrincipalType":"Application","appOwnerOrganizationId":"f8cdef31-a31e-4b4a-93e4-5f571e91255a","passwordCredentials":[],"keyCredentials":[]},
 {"id":"22222222-2222-4222-8222-000000000004","appId":"33333333-3333-4333-8333-000000000004","displayName":"id-app","accountEnabled":true,"servicePrincipalType":"ManagedIdentity","passwordCredentials":[],"keyCredentials":[]},
 {"id":"22222222-2222-4222-8222-000000000005","appId":"33333333-3333-4333-8333-000000000005","displayName":"vm-web01","accountEnabled":true,"servicePrincipalType":"ManagedIdentity","passwordCredentials":[],"keyCredentials":[]}]
'@
$global:Apps = Read-Json @'
[{"id":"44444444-4444-4444-8444-000000000001","appId":"33333333-3333-4333-8333-000000000001","passwordCredentials":[{"keyId":"55555555-0000-4000-8000-000000000001"},{"keyId":"55555555-0000-4000-8000-000000000002"}],"keyCredentials":[{"keyId":"55555555-0000-4000-8000-000000000003"}]}]
'@
$global:Owners = @{ '44444444-4444-4444-8444-000000000001' = @('11111111-1111-4111-8111-000000000001', '11111111-1111-4111-8111-000000000004'); '22222222-2222-4222-8222-000000000001' = @('11111111-1111-4111-8111-000000000001', '99999999-9999-4999-8999-000000000001') }
$global:Trusts = @{ '44444444-4444-4444-8444-000000000001' = @(@{ id = '66666666-0000-4000-8000-000000000001'; name = 'github-main' }) }
$global:Grants = @{ '22222222-2222-4222-8222-000000000004' = @(@{ id = 'grant_1-A'; principalId = '22222222-2222-4222-8222-000000000004'; resourceId = '22222222-2222-4222-8222-000000000003'; appRoleId = '77777777-0000-4000-8000-000000000001'; resourceDisplayName = 'Microsoft Graph' }) }
$global:Groups = @{ '11111111-1111-4111-8111-000000000001' = @('88888888-0000-4000-8000-000000000001') }
$global:Arm = [ordered]@{}
foreach ($r in Read-Json @'
[{"id":"$rg/providers/Microsoft.KeyVault/vaults/kv-app-prod","name":"kv-app-prod","type":"microsoft.keyvault/vaults","location":"westeurope","properties":{"enabledForTemplateDeployment":true,"accessPolicies":[{"tenantId":"t","objectId":"22222222-2222-4222-8222-000000000004","permissions":{"secrets":["get","list"]}},{"tenantId":"t","objectId":"99999999-9999-4999-8999-000000000009","permissions":{"secrets":["get"]}}]}},
 {"id":"$rg/providers/Microsoft.KeyVault/vaults/kv-shut","name":"kv-shut","type":"microsoft.keyvault/vaults","location":"westeurope","properties":{"publicNetworkAccess":"Disabled","networkAcls":{"bypass":"None","defaultAction":"Deny"},"accessPolicies":[]}},
 {"id":"$rg/providers/Microsoft.Storage/storageAccounts/stappprod","name":"stappprod","type":"microsoft.storage/storageaccounts","location":"westeurope","properties":{"allowBlobPublicAccess":true,"networkAcls":{"bypass":"AzureServices","defaultAction":"Allow","ipRules":[{"value":"203.0.113.9","action":"Allow"}],"virtualNetworkRules":[]}}},
 {"id":"$rg/providers/Microsoft.Compute/virtualMachines/vm-web01","name":"vm-web01","type":"microsoft.compute/virtualmachines","location":"westeurope","identity":{"principalId":"22222222-2222-4222-8222-000000000005","userAssignedIdentities":{"$rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/id-app":{"principalId":"22222222-2222-4222-8222-000000000004"}}},"properties":{"networkProfile":{"networkInterfaces":[{"id":"$rg/providers/Microsoft.Network/networkInterfaces/vm-web01-nic"}]}}},
 {"id":"/subscriptions/$sub/resourceGroups/rg-dr/providers/Microsoft.Compute/virtualMachines/vm-twin","name":"vm-twin","type":"microsoft.compute/virtualmachines","location":"westeurope","properties":{}},
 {"id":"$rg/providers/Microsoft.Compute/virtualMachines/vm-twin","name":"vm-twin","type":"microsoft.compute/virtualmachines","location":"westeurope","properties":{}},
 {"id":"$rg/providers/Microsoft.Network/networkInterfaces/vm-web01-nic","name":"vm-web01-nic","type":"microsoft.network/networkinterfaces","location":"westeurope","tags":{"team":"web"},"properties":{"ipConfigurations":[{"name":"ipconfig1","properties":{"privateIPAddress":"10.0.0.4"}}],"networkSecurityGroup":{"id":"$rg/providers/Microsoft.Network/networkSecurityGroups/nsg-web"}}},
 {"id":"$rg/providers/Microsoft.Web/sites/app-portal","name":"app-portal","type":"microsoft.web/sites","location":"westeurope","properties":{"state":"Running"}},
 {"id":"$rg/providers/Microsoft.Web/sites/app-portal/slots/staging","name":"app-portal/staging","type":"microsoft.web/sites/slots","location":"westeurope","properties":{"state":"Running"}},
 {"id":"$rg/providers/Microsoft.Sql/servers/sql-app-prod","name":"sql-app-prod","type":"microsoft.sql/servers","location":"westeurope","properties":{"publicNetworkAccess":"Enabled"}},
 {"id":"$rg/providers/Microsoft.Cache/Redis/redis-stuck","name":"redis-stuck","type":"microsoft.cache/redis","location":"westeurope","stuck":true,"properties":{"publicNetworkAccess":"Enabled"}},
 {"id":"$rg/providers/Microsoft.Logic/workflows/flow-1","name":"flow-1","type":"microsoft.logic/workflows","location":"westeurope","properties":{}},
 {"id":"$rg/providers/Microsoft.ManagedIdentity/userAssignedIdentities/id-app","name":"id-app","type":"microsoft.managedidentity/userassignedidentities","location":"westeurope","properties":{"principalId":"22222222-2222-4222-8222-000000000004"}},
 {"id":"/subscriptions/$sub/providers/Microsoft.Authorization/roleAssignments/r1","type":"ra","properties":{"scope":"/subscriptions/$sub","principalId":"11111111-1111-4111-8111-000000000001","principalType":"User","roleDefinitionId":"/subscriptions/$sub/providers/Microsoft.Authorization/roleDefinitions/8e3af657-a8ff-443c-a75c-2fe8c4bcb635"}},
 {"id":"$rg/providers/Microsoft.Authorization/roleAssignments/r2","type":"ra","properties":{"scope":"$rg","principalId":"22222222-2222-4222-8222-000000000004","principalType":"ServicePrincipal","roleDefinitionId":"/subscriptions/$sub/providers/Microsoft.Authorization/roleDefinitions/b24988ac-6180-42a0-ab88-20f7382dd24c","condition":"@Resource[x] StringEquals 'y'","conditionVersion":"2.0","description":"for the nightly job"}},
 {"id":"$rg/providers/Microsoft.Authorization/roleAssignments/r3","type":"ra","properties":{"scope":"$rg","principalId":"88888888-0000-4000-8000-000000000001","principalType":"Group","roleDefinitionId":"/subscriptions/$sub/providers/Microsoft.Authorization/roleDefinitions/b24988ac-6180-42a0-ab88-20f7382dd24c"}},
 {"id":"$rg/providers/Microsoft.Authorization/roleAssignments/r4","type":"ra","properties":{"scope":"$rg","principalId":"99999999-9999-4999-8999-000000000001","principalType":"User","roleDefinitionId":"/subscriptions/$sub/providers/Microsoft.Authorization/roleDefinitions/b24988ac-6180-42a0-ab88-20f7382dd24c"}}]
'@) { $global:Arm[$r.id.ToLower()] = $r }
$global:Stale = Read-Json '{"id":"$rg/providers/Microsoft.Authorization/roleAssignments/gone","properties":{"scope":"$rg","principalId":"11111111-1111-4111-8111-000000000001","principalType":"User","roleDefinitionId":"/x/b24988ac-6180-42a0-ab88-20f7382dd24c"}}'

function Merge($To, $From) {
    foreach ($p in $From.PSObject.Properties) {
        if ($p.Value -is [pscustomobject] -and $To.($p.Name) -is [pscustomobject]) { Merge $To.($p.Name) $p.Value }
        else { $To | Add-Member -NotePropertyName $p.Name -NotePropertyValue $p.Value -Force }
    }
}
function Copy-Json($o) { ConvertTo-Json -InputObject $o -Depth 30 | ConvertFrom-Json }
function Stop-Call([string] $Text) { throw "Response status code does not indicate success: $Text" }

function Get-MgContext { if ($global:SignedOut) { return }; [pscustomobject]@{ TenantId = $global:GraphTenant; AuthType = $global:AuthType; Account = $(if ($global:AuthType -ne 'AppOnly') { 'me@contoso.com' }); ClientId = $(if ($global:AuthType -eq 'AppOnly') { '33333333-3333-4333-8333-000000000001' } elseif ($global:OwnApp) { $global:OwnApp } else { '14d82eec-204b-4c2f-b7e8-296a70dab67e' }); Scopes = $global:Scopes } }
function Connect-MgGraph {
    param([string[]] $Scopes, [switch] $NoWelcome, $TenantId)
    # Asking for a permission that doesn't exist for a signed-in person fails the whole sign-in, so that's what happens here too
    foreach ($s in $Scopes) { if ($s -notin $global:Delegated) { throw "AADSTS70011: the scope $s is not valid." } }
    $global:Scopes = $Scopes; $global:SignedOut = $false
}
# The real modules bring these other names along, and a name like that wins over a function in a script
Set-Alias Connect-Graph Connect-MgGraph -Scope Global; Set-Alias Disconnect-Graph Disconnect-MgGraph -Scope Global; Set-Alias Login-AzAccount Connect-AzAccount -Scope Global; Set-Alias Add-AzAccount Connect-AzAccount -Scope Global
function Get-AzContext { [pscustomobject]@{ Tenant = [pscustomobject]@{ Id = $global:AzureTenant }; Account = [pscustomobject]@{ Id = $global:AzureAccount; Type = 'User' } } }
$global:AuthType = 'Delegated'; $global:AzureAccount = 'me@contoso.com'
$global:EntraRoles = @{ '22222222-2222-4222-8222-000000000004' = @('Application Administrator') }
# Faults a test can switch on: $Refuse and $RefuseGraph (403 on a change), $Throttle (429 on a search, always or only the first $ThrottleTimes times), $OwnApp (signed in through an app of their own), $Blind (403 on reading), $Power (a machine's state)
$global:GraphTenant = $global:AzureTenant = 'cccccccc-0000-4000-8000-000000000001'
$global:SignedOut = $true
$global:Delegated = 'User.Read', 'User.Read.All', 'User.EnableDisableAccount.All', 'User.RevokeSessions.All', 'User-PasswordProfile.ReadWrite.All', 'Directory.AccessAsUser.All', 'Directory.Read.All', 'Application.Read.All', 'Application.ReadWrite.All', 'AppRoleAssignment.ReadWrite.All'
$global:Ad = [System.Collections.Generic.List[string]]::new()
$global:AdOff = $false
$global:Slept = 0
function Start-Sleep { param([int] $Seconds) if ($Seconds -lt 5) { Microsoft.PowerShell.Utility\Start-Sleep -Seconds $Seconds } else { $global:Slept += $Seconds } }   # a long wait is only counted
function Get-ADUser { param($Identity, $Server) [pscustomobject]@{ Enabled = -not $global:AdOff } }
function Disable-ADAccount { param($Identity, $Server) $global:AdOff = $true; $global:Ad.Add("off $Identity $Server") }
function Set-ADAccountPassword { param($Identity, $Server, [switch] $Reset, [securestring] $NewPassword) if ($global:NoReset) { throw 'Access is denied' }; $global:Ad.Add("password $Identity $Server") }

function Invoke-MgGraphRequest {
    [CmdletBinding()] param([string] $Method, [string] $Uri, $Body, [string] $ContentType, [string] $OutputType)
    $global:Calls.Add([pscustomobject]@{ plane = 'graph'; method = $Method; uri = $Uri; body = $Body })
    if ($Uri -notlike 'https://graph.microsoft.com/v1.0/*') { throw "a strange address: $Uri" }
    $u = [uri]::UnescapeDataString(($Uri -replace '^https://graph\.microsoft\.com/v1\.0'))
    $b = if ($Body) { $Body | ConvertFrom-Json }
    $path, $query = ($u -split '\?', 2)
    if ($global:RefuseGraph -and $Method -ne 'GET' -and $path -like $global:RefuseGraph) { Stop-Call '403 (Forbidden).' }
    switch -Regex ($path) {
        '^/roleManagement/directory/roleAssignments$' { $id = if ($query -match "principalId eq '(.+?)'") { $Matches[1] }; return [pscustomobject]@{ value = @($global:EntraRoles[$id] | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ id = 'x'; principalId = $id; roleDefinition = [pscustomobject]@{ displayName = $_ } } }) } }
        '^/me$' { if ($global:AuthType -eq 'AppOnly' -or $global:NoMe) { Stop-Call '400 (Bad Request).' }; return [pscustomobject]@{ id = '99999999-9999-4999-8999-000000000009' } }
        '^/users$' { $mail = if ($query -match "mail eq '(.+?)'&") { $Matches[1] -replace "''", "'" }; return [pscustomobject]@{ value = @($global:People | Where-Object { $_.mail -eq $mail }) } }
        '^/users/([^/]+)(/.+)?$' {
            $who = $Matches[1]; $sub2 = $Matches[2]; $x = $global:People | Where-Object { $_.id -eq $who -or $_.userPrincipalName -eq $who }
            if (-not $x) { Stop-Call '404 (Not Found).' }
            if ($sub2 -eq '/revokeSignInSessions') { return [pscustomobject]@{ value = $true } }
            if ($sub2 -eq '/registeredDevices') { return [pscustomobject]@{ value = @($(if ($who -like '*0001') { $global:Devices })) } }
            if ($Method -eq 'PATCH') { if ($b.passwordProfile) { return }; Merge $x $b; return }
            return Copy-Json $x
        }
        '^/devices/(.+)$' { $id = $Matches[1]; Merge ($global:Devices | Where-Object id -EQ $id) $b; return }
        "^/servicePrincipals\(appId='(.+)'\)$" { $id = $Matches[1]; $x = $global:Sps | Where-Object appId -EQ $id; if ($x) { return Copy-Json $x }; Stop-Call '404 (Not Found).' }
        '^/applications$' { $id = if ($query -match "appId eq '(.+?)'") { $Matches[1] }; return [pscustomobject]@{ value = @($global:Apps | Where-Object appId -EQ $id | ForEach-Object { Copy-Json $_ }) } }
        '^/directoryObjects/(.+)/getMemberGroups$' { return [pscustomobject]@{ value = @($global:Groups[$Matches[1]] | Where-Object { $_ }) } }
        '^/(servicePrincipals|applications)/([^/]+)(/.+)?$' {
            $id = $Matches[2]; $rest = $Matches[3]; $x = $(if ($Matches[1] -eq 'servicePrincipals') { $global:Sps } else { $global:Apps }) | Where-Object id -EQ $id
            if (-not $x) { Stop-Call '404 (Not Found).' }
            if ($rest -match '^/owners(?:/(.+))?/\$ref$') { if ($Method -eq 'DELETE') { $o = $Matches[1]; $global:Owners[$id] = @($global:Owners[$id] | Where-Object { $_ -ne $o }) } else { $global:Owners[$id] = @($global:Owners[$id]) + $b.'@odata.id'.Split('/')[-1] }; return }
            if ($rest -eq '/owners') { return [pscustomobject]@{ value = @($global:Owners[$id] | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ id = $_ } }) } }
            if ($rest -eq '/removePassword') { $x.passwordCredentials = @($x.passwordCredentials | Where-Object keyId -NE $b.keyId); return }
            if ($rest -match '^/federatedIdentityCredentials(?:/(.+))?$') { if ($Method -eq 'DELETE') { $global:Trusts[$id] = @(); return }; return [pscustomobject]@{ value = @($global:Trusts[$id] | Where-Object { $_ } | ForEach-Object { [pscustomobject]$_ }) } }
            if ($rest -match '^/appRoleAssignments(?:/(.+))?$') { if ($Method -eq 'DELETE') { $global:Grants[$id] = @(); return }; if ($Method -eq 'POST') { $global:Grants[$id] = @($b); return }; return [pscustomobject]@{ value = @($global:Grants[$id] | Where-Object { $_ } | ForEach-Object { [pscustomobject]$_ }) } }
            if ($Method -eq 'PATCH') { Merge $x $b; return }
            return Copy-Json $x
        }
    }
    throw "no such Graph call: $Method $u"
}
function Invoke-AzRestMethod {
    [CmdletBinding()] param([ValidateSet('GET', 'POST', 'PUT', 'PATCH', 'DELETE')] [string] $Method, [string] $Path, [string] $Payload)
    $global:Calls.Add([pscustomobject]@{ plane = 'arm'; method = $Method; uri = $Path; body = $Payload })
    function Answer($Code, $Content) { [pscustomobject]@{ StatusCode = $Code; Content = $(if ($null -ne $Content) { ConvertTo-Json -InputObject $Content -Depth 30 -Compress }) } }
    $p, $query = $Path -split '\?', 2; $key = $p.ToLower(); $b = if ($Payload) { $Payload | ConvertFrom-Json }
    if ($query -notmatch '^api-version=\d{4}-\d\d-\d\d(-preview)?$') { return Answer 400 @{ error = @{ message = 'no api version' } } }
    if ($key -eq '/subscriptions') { return Answer 200 @{ value = @(@{ subscriptionId = $sub }) } }
    if ($key -eq '/providers/microsoft.resourcegraph/resources') {
        if ($global:Throttle -and $b.query -like $global:Throttle -and ($null -eq $global:ThrottleTimes -or $global:ThrottleTimes-- -gt 0)) { return Answer 429 @{ error = @{ code = 'RateLimiting'; message = 'Please provide below info when asking for support' } } }
        $ids = @(([regex]"in~ \(([^)]*)\)").Matches($b.query) | ForEach-Object { $_.Groups[1].Value.Split(',') } | ForEach-Object { $_.Trim(" '") })
        $rows = if ($b.query -like 'authorizationresources*') { @($global:Arm.Values | Where-Object { $_.type -eq 'ra' -and $_.properties.principalId -in $ids }) + @($global:Stale | Where-Object { $_.properties.principalId -in $ids }) }
        elseif ($b.query -like '*mv-expand policy*') { foreach ($v in $global:Arm.Values | Where-Object type -EQ 'microsoft.keyvault/vaults') { $limit = if ($b.query -match 'accessPolicies limit (\d+)') { [int]$Matches[1] } else { 128 }   # what the real service does
            foreach ($a in $v.properties.accessPolicies | Select-Object -First $limit | Where-Object { $_.objectId -in $ids }) { @{ id = $v.id; name = $v.name; policy = $a } } } }
        else { $t = if ($b.query -match "type =~ '([^']+)'") { $Matches[1] }; $global:Arm.Values | Where-Object { $_.name -in $ids -and $(if ($t) { $_.type -eq $t } else { $_.properties.publicNetworkAccess }) } | ForEach-Object { @{ id = $_.id; name = $_.name } } }
        # in pages of two, to test that nothing is lost after the first one
        $rows = @($rows | Where-Object { $_ }); $from = [int]$b.options.'$skipToken'; $out = @{ data = @($rows | Select-Object -Skip $from -First 2) }; if ($rows.Count -gt $from + 2) { $out.'$skipToken' = "$($from + 2)" }
        return Answer 200 $out
    }
    if ($key -match '/roledefinitions/(.+)$') { return Answer 200 @{ properties = @{ roleName = $(if ($Matches[1] -like '8e3af*') { 'Owner' } else { 'Contributor' }) } } }
    if ($key -match '^/subscriptions/[^/]+/providers/(microsoft\.[a-z]+)$') { return Answer 200 @{ resourceTypes = @(@{ resourceType = 'servers'; apiVersions = @('2024-11-01-preview', '2023-08-01') }, @{ resourceType = 'Redis'; apiVersions = @('2024-11-01') }, @{ resourceType = 'workflows'; apiVersions = @('2019-05-01') }) } }
    if ($key -match '^(.+/vaults/[^/]+)/accesspolicies/(add|remove)$') {
        $v = $global:Arm[$Matches[1]]; $verb = $Matches[2]; foreach ($a in $b.properties.accessPolicies) { $v.properties.accessPolicies = @($v.properties.accessPolicies | Where-Object objectId -NE $a.objectId); if ($verb -eq 'add') { $v.properties.accessPolicies += $a } }
        return Answer 200 @{}
    }
    if ($global:Blind -and $Method -eq 'GET' -and $key -like $global:Blind) { return Answer 403 @{ error = @{ message = 'You may not read this.' } } }
    if ($key -match '/basicpublishingcredentialspolicies/') { if ($Method -eq 'PUT') { $global:Arm[$key] = [pscustomobject]@{ type = 'policy'; properties = $b.properties } }; return Answer 200 $(if ($global:Arm[$key]) { $global:Arm[$key] } else { @{ properties = @{ allow = $true } } }) }
    if ($key -match '^(.+/sites/[^/]+)/slots$') { $at = $key; return Answer 200 @{ value = @($global:Arm.GetEnumerator() | Where-Object { $_.Key -like "$at/*" -and $_.Key -notlike '*policies*' } | ForEach-Object { $_.Value }) } }
    if ($key -match '/instanceview$') { return Answer 200 @{ statuses = @(@{ code = 'ProvisioningState/succeeded' }, @{ code = $(if ($global:Off) { 'PowerState/deallocated' } elseif ($global:Power) { $global:Power } else { 'PowerState/running' }) }) } }
    if ($Method -eq 'POST') {
        switch -Regex ($key) {
            '/deallocate$' { $global:Off = $true; return Answer 202 $null }
            '^(.+)/stop$' { $global:Arm[$Matches[1]].properties.state = 'Stopped'; return Answer 200 $null }
            '^(.+)/start$' { if ($global:Arm[$Matches[1]].properties.state) { $global:Arm[$Matches[1]].properties.state = 'Running' } else { $global:Off = $false }; return Answer 200 $null }
            '/(newpassword|regeneratekey|revokeuserdelegationkeys)$' { return Answer 200 @{ keys = @(@{ keyName = 'key1'; value = 'TOP-SECRET-NEW-KEY' }) } }
        }
        return Answer 404 @{ error = @{ code = 'NotFound'; message = "no such action $key" } }
    }
    $x = $global:Arm[$key]
    if ($Method -eq 'PUT') { $n = $b; $n | Add-Member id $p -Force; if ($x) { foreach ($k in 'name', 'type') { $n | Add-Member $k $x.$k -Force } } elseif ($key -match '/roleassignments/') { $n | Add-Member type 'ra'; $n.properties | Add-Member scope ($p -replace '/providers/Microsoft\.Authorization/.+$') -Force }; if ($key -match 'networksecuritygroups') { $n.properties | Add-Member provisioningState 'Succeeded' -Force }; $global:Arm[$key] = $n; return Answer 201 $n }
    if (-not $x) { return Answer 404 @{ error = @{ code = 'ResourceNotFound'; message = "The resource $p was not found." } } }
    if ($global:Refuse -and $Method -ne 'GET' -and $key -like $global:Refuse) { return Answer 403 @{ error = @{ code = 'AuthorizationFailed'; message = "The client does not have authorization to perform this action." } } }
    if ($Method -eq 'DELETE') { $global:Arm.Remove($key); return Answer 200 $null }
    if ($Method -eq 'PATCH') { if (-not $x.stuck) { Merge $x $b }; return Answer 200 $x }
    Answer 200 $x
}
function Get-World { ConvertTo-Json -InputObject @{ people = $global:People; devices = $global:Devices; sps = $global:Sps; apps = @($global:Apps); owners = $global:Owners; trusts = $global:Trusts; grants = $global:Grants; arm = @($global:Arm.Values | Sort-Object id); off = [bool]$global:Off } -Depth 30 -Compress }
