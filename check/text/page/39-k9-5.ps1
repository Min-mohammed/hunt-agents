& {
$ErrorActionPreference = 'Stop'
$base  = 'https://graph.microsoft.com/v1.0/policies/crossTenantAccessPolicy'
$names = 'b2bCollaborationInbound', 'b2bCollaborationOutbound', 'b2bDirectConnectInbound', 'b2bDirectConnectOutbound'
function Get-Rules($Policy) {
    foreach ($n in $names) { foreach ($part in 'usersAndGroups', 'applications') {
        "$n $part $($Policy.$n.$part.accessType) $(@($Policy.$n.$part.targets | ForEach-Object { $_.target } | Sort-Object) -join ' ')" } }
}
function Restore-Access($Uri, $Old, $What) {
    try {
        $body = @{}
        foreach ($n in $names) { $body[$n] = $Old.$n }
        Invoke-MgGraphRequest -Method PATCH -Uri $Uri -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 12) | Out-Null
        $now = Invoke-MgGraphRequest -Method GET -Uri $Uri -OutputType Hashtable
        if (((Get-Rules $now) -join "`n") -eq ((Get-Rules $Old) -join "`n")) { "$(Get-Date -Format o) restored $What" }
        else { "$(Get-Date -Format o) FAILED ${What}: it doesn't match the saved file" }
    } catch { "$(Get-Date -Format o) FAILED ${What}: $($_.Exception.Message)" }
}
$default  = Get-Content '.\xtap-default-before.json' -Raw | ConvertFrom-Json
$partners = @((Get-Content '.\xtap-partners-before.json' -Raw | ConvertFrom-Json).value)
Restore-Access "$base/default" $default 'the default'
foreach ($p in $partners) { Restore-Access "$base/partners/$($p.tenantId)" $p "tenant $($p.tenantId)" }
}
