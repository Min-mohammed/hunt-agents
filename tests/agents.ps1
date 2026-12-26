# A pretend Microsoft Graph with AI agents, apps and people in it, for tests/agents.mjs. It answers like the documented calls:
# in pages, only for permissions that were asked for, and only under the address that fits the kind of object.
$global:Calls = [System.Collections.Generic.List[object]]::new()
$global:Scopes = @()
$global:Documented = 'AgentIdentity.Read.All', 'AgentIdentity.EnableDisable.All', 'AgentIdentityBlueprintPrincipal.Read.All', 'AgentIdentityBlueprintPrincipal.EnableDisable.All', 'Policy.Read.All', 'Policy.ReadWrite.ConditionalAccess', 'Application.Read.All'
$B1 = 'bbbbbbbb-0000-4000-8000-000000000001'; $B2 = 'bbbbbbbb-0000-4000-8000-000000000002'; $B3 = 'bbbbbbbb-0000-4000-8000-000000000003'
$global:Objects = @(
    [pscustomobject]@{ type = 'agentIdentityBlueprintPrincipal'; id = '10000000-0000-4000-8000-000000000001'; appId = $B1; displayName = 'Help desk template'; accountEnabled = $true; owners = @('Dana Reyes') }
    [pscustomobject]@{ type = 'agentIdentityBlueprintPrincipal'; id = '10000000-0000-4000-8000-000000000002'; appId = $B2; displayName = 'Vendor template'; accountEnabled = $true; owners = @() }
    [pscustomobject]@{ type = 'agentIdentityBlueprintPrincipal'; id = '10000000-0000-4000-8000-000000000003'; appId = $B3; displayName = 'Old template'; accountEnabled = $false; owners = @() }
    [pscustomobject]@{ type = 'agentIdentity'; id = '20000000-0000-4000-8000-000000000001'; agentIdentityBlueprintId = $B1; displayName = 'Help desk, Oslo'; accountEnabled = $true; owners = @('Dana Reyes', "Sam O'Neil") }
    [pscustomobject]@{ type = 'agentIdentity'; id = '20000000-0000-4000-8000-000000000002'; agentIdentityBlueprintId = $B1; displayName = "Help desk, K$([char]0xF6)ln"; accountEnabled = $true; owners = @() }
    [pscustomobject]@{ type = 'agentIdentity'; id = '20000000-0000-4000-8000-000000000003'; agentIdentityBlueprintId = $B2; displayName = 'Invoices'; accountEnabled = $true; owners = @('Kim') }
    [pscustomobject]@{ type = 'agentIdentity'; id = '20000000-0000-4000-8000-000000000004'; agentIdentityBlueprintId = $B2; displayName = 'Retired'; accountEnabled = $false; owners = @() }
    [pscustomobject]@{ type = 'agentIdentity'; id = '20000000-0000-4000-8000-000000000005'; agentIdentityBlueprintId = $B2; displayName = 'Travel'; accountEnabled = $true; owners = @() }
)
$global:Policies = [System.Collections.Generic.List[object]]::new()
$global:Policies.Add([pscustomobject]@{ id = 'p1'; displayName = 'Require MFA'; state = 'enabled' })
$global:Policies.Add([pscustomobject]@{ id = 'p2'; displayName = 'IR-05 Block workload identities'; state = 'enabled' })
$global:Refuse = ''    # a part of an address that is refused, to see what a script does then

function Connect-MgGraph {
    param([string[]] $Scopes, [switch] $NoWelcome, $TenantId)
    foreach ($s in $Scopes) { if ($s -notin $global:Documented) { throw "AADSTS70011: the scope $s is not valid." } }
    if ($TenantId -notmatch '^[0-9a-f-]{36}$') { throw "a strange tenant: $TenantId" }
    $global:Scopes = @($global:Scopes) + $Scopes | Select-Object -Unique
}
function Need([string[]] $Any) { if (-not ($Any | Where-Object { $_ -in $global:Scopes })) { throw 'Response status code does not indicate success: Forbidden (Forbidden). Insufficient privileges to complete the operation.' } }
function Invoke-MgGraphRequest {
    [CmdletBinding()] param([string] $Method = 'GET', [string] $Uri, $Body, [string] $ContentType, [string] $OutputType, [Collections.IDictionary] $Headers)
    $global:Calls.Add([pscustomobject]@{ method = $Method; uri = $Uri; body = $Body })
    if ($global:Refuse -and $Uri -like "*$($global:Refuse)*") { throw 'Response status code does not indicate success: TooManyRequests (Too Many Requests).' }
    if ($Body -and $ContentType -ne 'application/json') { throw 'no content type' }
    $b = if ($Body) { $Body | ConvertFrom-Json }
    if ($Uri -match '^https://graph\.microsoft\.com/v1\.0/servicePrincipals/microsoft\.graph\.(agentIdentity|agentIdentityBlueprintPrincipal)(?:\?\$skiptoken=(\d+))?$') {
        $type = $Matches[1]; $from = [int] $Matches[2]; Need @($(if ($type -eq 'agentIdentity') { 'AgentIdentity.Read.All' } else { 'AgentIdentityBlueprintPrincipal.Read.All' }))
        $all = @($global:Objects | Where-Object type -eq $type); $page = [ordered]@{ value = @($all | Select-Object -Skip $from -First 2 | Select-Object * -ExcludeProperty type, owners) }
        if ($all.Count -gt $from + 2) { $page.'@odata.nextLink' = "https://graph.microsoft.com/v1.0/servicePrincipals/microsoft.graph.${type}?`$skiptoken=$($from + 2)" }
        return [pscustomobject] $page
    }
    if ($Uri -match '^https://graph\.microsoft\.com/v1\.0/servicePrincipals/([0-9a-f-]{36})/microsoft\.graph\.(\w+?)(/owners)?$') {
        $id = $Matches[1]; $type = $Matches[2]; $owners = $Matches[3]; $one = $global:Objects | Where-Object { $_.id -eq $id -and $_.type -eq $type }
        if (-not $one) { throw 'Response status code does not indicate success: NotFound (Not Found).' }
        if ($owners) { if ($Method -ne 'GET') { throw 'wrong method' }; Need 'Application.Read.All', "$($type.Substring(0, 1).ToUpper())$($type.Substring(1)).Read.All"; return [pscustomobject]@{ value = @($one.owners | ForEach-Object { [pscustomobject]@{ id = 'x'; displayName = $_ } }) } }
        if ($Method -ne 'PATCH') { throw "wrong method: $Method" }
        Need "$($type.Substring(0, 1).ToUpper())$($type.Substring(1)).EnableDisable.All"
        if (@($b.PSObject.Properties.Name) -join ',' -ne 'accountEnabled' -or $b.accountEnabled -isnot [bool]) { throw 'BadRequest: this permission only allows accountEnabled.' }
        $one.accountEnabled = $b.accountEnabled; return
    }
    if ($Uri -match '^https://graph\.microsoft\.com/beta/identity/conditionalAccess/policies(?:/(.+))?$') {
        $id = $Matches[1]
        if ($Method -eq 'GET') { Need 'Policy.Read.All'; return [pscustomobject]@{ value = @($global:Policies) } }
        Need 'Policy.ReadWrite.ConditionalAccess'
        if ($Method -eq 'POST') { $b | Add-Member id "new$($global:Policies.Count)"; $global:Policies.Add($b); return $b }
        if ($Method -eq 'PATCH') { ($global:Policies | Where-Object id -eq $id).state = $b.state; return }
    }
    if ($Uri -eq 'https://graph.microsoft.com/v1.0/$batch') {
        if (@($b.requests).Count -gt 20) { throw 'BadRequest: at most 20 requests in a batch.' }
        return [pscustomobject]@{ responses = @(foreach ($r in $b.requests) {
            if ($r.method -eq 'POST' -and $r.url -match '^/users/([0-9a-f-]{36})/revokeSignInSessions$') { [pscustomobject]@{ id = $r.id; status = $(if ($global:Refuse -and $r.url -like "*$($global:Refuse)*") { 403 } else { 200 }) }; continue }
            if ($r.method -ne 'PATCH' -or $r.url -notmatch '^/(users|servicePrincipals)/([0-9a-f-]{36})$') { throw "no such call in a batch: $($r.method) $($r.url)" }
            $id = $Matches[2]; $one = $(if ($Matches[1] -eq 'users') { $global:People } else { $global:Apps + $global:Objects }) | Where-Object id -eq $id
            $status = if (-not $one) { 404 } elseif ($global:Refuse -and $r.url -like "*$($global:Refuse)*") { 403 } else { $one.accountEnabled = $r.body.accountEnabled; 204 }
            [pscustomobject]@{ id = $r.id; status = $status }
        }) }
    }
    if ($Uri -eq 'https://graph.microsoft.com/v1.0/policies/authorizationPolicy') {
        if ($Method -eq 'GET') { return $global:AuthPolicy | ConvertTo-Json -Depth 9 }
        $global:AuthPolicy = $Body | ConvertFrom-Json -AsHashtable; return
    }
    if ($Uri -eq 'https://graph.microsoft.com/beta/policies/defaultAppManagementPolicy') {
        # Report mode ('audit') is only shown to a request that asks for it, as Microsoft documents
        if ($Method -eq 'GET') { $now = $global:AppPolicy | ConvertTo-Json -Depth 9; if ($Headers.Prefer -ne 'include-unknown-enum-members') { $now = $now -replace '"audit"', '"unknownFutureValue"' }; if ($OutputType -eq 'Json') { return $now } else { return $now | ConvertFrom-Json } }
        # What the documentation leaves open is played the hard way: what a body leaves out stays, on every level, and a read-only value or a stand-in for an unknown one is refused
        if ($Body -match 'isStateSetByMicrosoft|unknownFutureValue') { throw 'Response status code does not indicate success: BadRequest (Bad Request).' }
        Merge $global:AppPolicy ($Body | ConvertFrom-Json -AsHashtable); return
    }
    throw "no such Graph call: $Method $Uri"
}
function Merge($Into, $From) { foreach ($k in @($From.Keys)) { if ($From[$k] -is [Collections.IDictionary] -and $Into[$k] -is [Collections.IDictionary]) { Merge $Into[$k] $From[$k] } else { $Into[$k] = $From[$k] } } }

# Ordinary apps, people and tenant policies, for the other scripts of K3 and K4
$ms = 'f8cdef31-a31e-4b4a-93e4-5f571e91255a'; $own = 'cccccccc-0000-4000-8000-000000000001'
function NewApp($N, $Name, $Owner, $On = $true, $Type = 'Application') { [pscustomobject]@{ id = "30000000-0000-4000-8000-00000000000$N"; appId = "aaaaaaaa-0000-4000-8000-00000000000$N"; displayName = $Name; accountEnabled = $On; appOwnerOrganizationId = $Owner; servicePrincipalType = $Type } }
$global:Apps = @((NewApp 1 'SIEM' $own), (NewApp 2 'Payroll' $own), (NewApp 3 'Vendor' 'dddddddd-0000-4000-8000-000000000001'), (NewApp 4 'Exchange' $ms), (NewApp 5 'Robot' $own $true 'ManagedIdentity'), (NewApp 6 'Asleep' $own $false))
$global:People = @(1..4 | ForEach-Object { [pscustomobject]@{ id = "40000000-0000-4000-8000-00000000000$_"; userPrincipalName = "user$_@example.com"; accountEnabled = $_ -ne 4 } })
$global:AuthPolicy = @{ allowInvitesFrom = 'everyone'; defaultUserRolePermissions = @{ allowedToCreateApps = $true; permissionGrantPoliciesAssigned = @('ManagePermissionGrantsForSelf.microsoft-user-default-low') } }
$global:AppPolicy = @{ isEnabled = $true; applicationRestrictions = @{ passwordCredentials = @(); keyCredentials = @(); identifierUris = @{ nonDefaultUriAddition = @{ state = 'enabled'; isStateSetByMicrosoft = $true } } }; servicePrincipalRestrictions = @{ passwordCredentials = @(); credentials = @{ foreignServicePrincipalCredentialAddition = @{ state = 'enabled'; isStateSetByMicrosoft = $true } } } }
function global:Start-Sleep { }
# In a module of their own, like the real commands: these don't see the $ErrorActionPreference of the script that calls them
New-Module -Name PretendGraph {
    function Fail($Cmdlet) { $Cmdlet.WriteError([Management.Automation.ErrorRecord]::new([Exception]::new('Insufficient privileges to complete the operation.'), 'Authorization_RequestDenied', 'PermissionDenied', $null)) }
    function Show($One) { $h = [ordered]@{ AdditionalProperties = @{} }; foreach ($p in $One.PSObject.Properties) { if ($p.Name -notin 'type', 'owners') { $h[$p.Name] = $p.Value } }
        if ($One.type) { $h.AdditionalProperties.'@odata.type' = "#microsoft.graph.$($One.type)"; $h.servicePrincipalType = $(if ($One.type -eq 'agentIdentity') { 'ServiceIdentity' } else { 'Application' }) }; [pscustomobject] $h }
    function Get-MgServicePrincipal { [CmdletBinding()] param([switch] $All, [string[]] $Property, [string] $Filter)
        if ($Filter) { if ($Filter -notmatch "^appId eq '(.+)'$") { throw 'filter' }; $id = $Matches[1]; $global:Apps | Where-Object appId -eq $id | ForEach-Object { Show $_ }; return }
        $global:Apps[0..1] | ForEach-Object { Show $_ }
        if ($global:Refuse -eq 'page 2') { Fail $PSCmdlet; return }
        @($global:Apps[2..9]) + $global:Objects | ForEach-Object { Show $_ } }
    function New-MgServicePrincipal { [CmdletBinding()] param([string] $AppId)
        $one = [pscustomobject]@{ id = [guid]::NewGuid().Guid; appId = $AppId; displayName = "Tool $($AppId.Substring(0, 8))"; accountEnabled = $true }; $global:Apps += $one; Show $one }
    function Update-MgServicePrincipal { [CmdletBinding()] param([string] $ServicePrincipalId, [switch] $AccountEnabled)
        $one = $global:Apps | Where-Object id -eq $ServicePrincipalId
        if ($global:Refuse -and $one.appId -like "*$($global:Refuse)*") { Fail $PSCmdlet; return }
        $one.accountEnabled = [bool] $AccountEnabled }
    function Update-MgPolicyAuthorizationPolicy { [CmdletBinding()] param($BodyParameter) if ($global:Refuse -eq 'role') { Fail $PSCmdlet; return }; $global:AuthPolicy = $BodyParameter }
    function Get-MgUser { [CmdletBinding()] param([switch] $All, [string[]] $Property)
        $global:People[0..1] | ForEach-Object { Show $_ }; if ($global:Refuse -eq 'page 2') { Fail $PSCmdlet; return }; $global:People[2..9] | ForEach-Object { Show $_ } }
    function Get-MgRoleManagementDirectoryRoleAssignment { [CmdletBinding()] param([switch] $All) [pscustomobject]@{ PrincipalId = $global:People[1].id }; if ($global:Refuse -eq 'role list') { Fail $PSCmdlet } }
    Export-ModuleMember -Function *-Mg*
} | Import-Module -Global
