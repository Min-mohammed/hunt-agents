$log  = ".\revoke-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"
$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}'

function Send-IrBatch([string[]] $Ids) {
    $last = @{}
    for ($i = 0; $i -lt $Ids.Count; $i += 20) {
        $todo = @($Ids[$i..([Math]::Min($i + 19, $Ids.Count - 1))])
        for ($try = 1; $todo.Count -and $try -le 8; $try++) {
            $requests = @($todo | ForEach-Object { @{ id = $_; method = 'POST'; url = "/users/$_/revokeSignInSessions"; headers = @{ 'Content-Type' = 'application/json' }; body = @{} } })
            try { $answer = Invoke-MgGraphRequest -Method POST -Uri 'https://graph.microsoft.com/v1.0/$batch' -ContentType 'application/json' -Body (@{ requests = $requests } | ConvertTo-Json -Depth 6) -OutputType PSObject }
            catch { $todo | ForEach-Object { $last[$_] = 503; "$(Get-Date -Format o),$_,503" } | Add-Content -Path $log; Start-Sleep -Seconds (5 * $try); continue }
            $answer.responses | ForEach-Object { $last[$_.id] = $_.status; "$(Get-Date -Format o),$($_.id),$($_.status)" } | Add-Content -Path $log
            $todo = @($answer.responses | Where-Object { $_.status -eq 429 -or $_.status -ge 500 } | ForEach-Object { $_.id })
            if ($todo.Count) { Start-Sleep -Seconds (5 * $try) }
        }
    }
    $bad = @($Ids | Where-Object { $last[$_] -notmatch '^2' })
    "$($Ids.Count - $bad.Count) of $($Ids.Count) signed out. $($bad.Count) FAILED"
}

& {
$users  = Get-MgUser -All -Property Id -ErrorAction Stop | Where-Object { $_.Id -notin $keep }
if (-not $users) { throw 'Stopped. The list of users could not be read, so nobody was signed out.' }
$admins = @()
try { $admins = Get-MgRoleManagementDirectoryRoleAssignment -All -ErrorAction Stop | ForEach-Object { $_.PrincipalId } | Select-Object -Unique }
catch { "The list of administrators could not be read, so they are in the second group and not first: $($_.Exception.Message)" }
$first  = @($users.Id | Where-Object { $_ -in $admins })
$rest   = @($users.Id | Where-Object { $_ -notin $admins })

'Administrators:'; Send-IrBatch $first
'Everyone else:';  Send-IrBatch $rest
}
