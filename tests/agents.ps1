# A pretend Microsoft Graph with AI agents in it, for tests/agents.mjs. It answers like the documented calls:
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
    [CmdletBinding()] param([string] $Method = 'GET', [string] $Uri, $Body, [string] $ContentType, [string] $OutputType)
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
    throw "no such Graph call: $Method $Uri"
}
