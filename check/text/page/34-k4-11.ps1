& {
$ErrorActionPreference = 'Stop'
$uri = 'https://graph.microsoft.com/beta/identity/conditionalAccess/policies'
$all = (Invoke-MgGraphRequest -Method GET -Uri $uri -OutputType PSObject).value
foreach ($policy in $all | Where-Object { $_.displayName -like 'IR-04 *' }) {
    Invoke-MgGraphRequest -Method PATCH -Uri "$uri/$($policy.id)" -ContentType 'application/json' -Body '{"state":"disabled"}' | Out-Null
    "off: $($policy.displayName)"
}
}
