& {
$ErrorActionPreference = 'Stop'
if (Test-Path '.\agents-before.csv') { throw 'agents-before.csv exists already. It is your way back, so move it away before you make a new list.' }
$scopes = 'AgentIdentity.Read.All', 'AgentIdentity.EnableDisable.All', 'AgentIdentityBlueprintPrincipal.Read.All', 'AgentIdentityBlueprintPrincipal.EnableDisable.All', 'Policy.Read.All', 'Policy.ReadWrite.ConditionalAccess', 'Application.Read.All'
Connect-MgGraph -TenantId '{{TENANT_ID}}' -Scopes $scopes -NoWelcome
$graph = 'https://graph.microsoft.com/v1.0/servicePrincipals'
$list  = foreach ($type in 'agentIdentity', 'agentIdentityBlueprintPrincipal') {
    $uri = "$graph/microsoft.graph.$type"
    while ($uri) {
        $page = Invoke-MgGraphRequest -Method GET -Uri $uri -OutputType PSObject
        foreach ($one in $page.value) {
            $owners = (Invoke-MgGraphRequest -Method GET -Uri "$graph/$($one.id)/microsoft.graph.$type/owners" -OutputType PSObject).value
            [pscustomobject]@{
                Kind      = $(if ($type -eq 'agentIdentity') { 'agent' } else { 'blueprint' })
                Name      = $one.displayName
                Enabled   = $one.accountEnabled
                Owners    = @($owners | ForEach-Object { $_.displayName }) -join '; '
                Blueprint = $(if ($type -eq 'agentIdentity') { $one.agentIdentityBlueprintId } else { $one.appId })
                Type      = $type
                Id        = $one.id
            }
        }
        $uri = $page.'@odata.nextLink'
    }
}
$list | Export-Csv '.\agents-before.csv' -NoTypeInformation -Encoding UTF8
$list | Format-Table Kind, Name, Enabled, Owners, Id
"$(@($list | Where-Object Kind -eq 'agent').Count) agents and $(@($list | Where-Object Kind -eq 'blueprint').Count) blueprints saved to agents-before.csv"
}
