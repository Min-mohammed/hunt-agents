& {
$ErrorActionPreference = 'Stop'
$rows    = @(Import-Csv '.\agents-before.csv')
$cleared = @(Get-Content '.\cleared-agents.txt' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$pick    = @($rows | Where-Object { $_.Kind -eq 'agent' -and $_.Id -in $cleared })
$wrong   = @($cleared | Where-Object { $_ -notin $pick.Id })
if ($wrong) { throw "No agent in agents-before.csv has this Id: $($wrong -join ', ')" }

# An agent only works when its blueprint is on, so the blueprints come first. What was off before the cut stays off
$on = @($rows | Where-Object { $_.Enabled -eq 'True' -and $_.Kind -eq 'blueprint' -and $_.Blueprint -in $pick.Blueprint }) + @($pick | Where-Object { $_.Enabled -eq 'True' })
foreach ($row in $on) {
    try {
        Invoke-MgGraphRequest -Method PATCH -Uri "https://graph.microsoft.com/v1.0/servicePrincipals/$($row.Id)/microsoft.graph.$($row.Type)" -ContentType 'application/json' -Body '{"accountEnabled":true}' | Out-Null
        "switched on $($row.Kind) $($row.Name)"
    } catch { "FAILED $($row.Kind) $($row.Name): $($_.Exception.Message)" }
}
}
