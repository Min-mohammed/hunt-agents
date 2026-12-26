$log  = ".\apps-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"

function Set-IrAppState([string[]] $Ids, [bool] $Enabled) {
    $last = @{}
    for ($i = 0; $i -lt $Ids.Count; $i += 20) {
        $todo = @($Ids[$i..([Math]::Min($i + 19, $Ids.Count - 1))])
        for ($try = 1; $todo.Count -and $try -le 8; $try++) {
            $requests = @($todo | ForEach-Object { @{ id = $_; method = 'PATCH'; url = "/servicePrincipals/$_"; headers = @{ 'Content-Type' = 'application/json' }; body = @{ accountEnabled = $Enabled } } })
            try { $answer = Invoke-MgGraphRequest -Method POST -Uri 'https://graph.microsoft.com/v1.0/$batch' -ContentType 'application/json' -Body (@{ requests = $requests } | ConvertTo-Json -Depth 6) -OutputType PSObject }
            catch { $todo | ForEach-Object { $last[$_] = 503; "$(Get-Date -Format o),$_,503" } | Add-Content -Path $log; Start-Sleep -Seconds (5 * $try); continue }
            $answer.responses | ForEach-Object { $last[$_.id] = $_.status; "$(Get-Date -Format o),$($_.id),$($_.status)" } | Add-Content -Path $log
            $todo = @($answer.responses | Where-Object { $_.status -eq 429 -or $_.status -ge 500 } | ForEach-Object { $_.id })
            if ($todo.Count) { Start-Sleep -Seconds (5 * $try) }
        }
    }
    $bad = @($Ids | Where-Object { $last[$_] -notmatch '^2' })
    "$($Ids.Count - $bad.Count) of $($Ids.Count) switched $(if ($Enabled) { 'on' } else { 'off' }). $($bad.Count) FAILED"
}
& {
if (-not (Test-Path '.\keep-apps.txt')) { throw 'Stopped. Create keep-apps.txt first. An empty file is fine.' }
if (-not (Test-Path '.\apps-enabled-before.csv')) { throw 'Stopped. apps-enabled-before.csv is missing. Save the list first, with step 1.' }
$rows  = @(Import-Csv '.\apps-enabled-before.csv' -ErrorAction Stop)
$keep  = @(Get-Content '.\keep-apps.txt' -ErrorAction Stop | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$wrong = @($keep | Where-Object { $_ -notin $rows.AppId })
if ($wrong) { throw "Not in apps-enabled-before.csv, so check them first: $($wrong -join ', ')" }
Set-IrAppState @($rows | Where-Object { $_.AppId -notin $keep } | ForEach-Object { $_.Id }) $false
}
