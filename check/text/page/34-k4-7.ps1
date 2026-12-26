& {
$Run = $false   # $false only shows what would happen. $true does it

$ErrorActionPreference = 'Stop'
$rows  = @(Import-Csv '.\agents-before.csv')
$lines = @(Get-Content '.\keep-agents.txt' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$keep  = @($rows | Where-Object { $_.Id -in $lines -or $_.Blueprint -in $lines })
$wrong = @($lines | Where-Object { $_ -notin $rows.Id -and $_ -notin $rows.Blueprint })
if ($wrong) { throw "Not in agents-before.csv, so check them first: $($wrong -join ', ')" }

# A blueprint that is off stops every agent made from it, so the blueprint of an agent you keep stays on
$off = @($rows | Where-Object { $_.Enabled -eq 'True' -and $_.Id -notin $keep.Id -and -not ($_.Kind -eq 'blueprint' -and $_.Blueprint -in $keep.Blueprint) })
foreach ($row in $off) {
    if (-not $Run) { "would switch off $($row.Kind) $($row.Name)"; continue }
    try {
        Invoke-MgGraphRequest -Method PATCH -Uri "https://graph.microsoft.com/v1.0/servicePrincipals/$($row.Id)/microsoft.graph.$($row.Type)" -ContentType 'application/json' -Body '{"accountEnabled":false}' | Out-Null
        "switched off $($row.Kind) $($row.Name)"
    } catch { "FAILED $($row.Kind) $($row.Name): $($_.Exception.Message)" }
}
"$($off.Count) of $($rows.Count) listed. Kept: $(@($keep.Name) -join ', ')"
}
