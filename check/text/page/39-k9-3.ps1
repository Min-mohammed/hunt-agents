& {
$ErrorActionPreference = 'Stop'
$keep   = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}'
$rows   = @(Import-Csv '.\guests-before.csv' -ErrorAction Stop | Where-Object { $_.AccountEnabled -eq 'True' -and $_.Id -notin $keep })
$failed = 0
foreach ($row in $rows) {
    try {
        Update-MgUser -UserId $row.Id -AccountEnabled:$false -ErrorAction Stop
        "$(Get-Date -Format o) disabled $($row.UserPrincipalName)"
    } catch { $failed++; "$(Get-Date -Format o) FAILED $($row.UserPrincipalName): $($_.Exception.Message)" }
}
try {
    Update-MgPolicyAuthorizationPolicy -BodyParameter @{ allowInvitesFrom = 'none' } -ErrorAction Stop
    "$(Get-Date -Format o) nobody can invite guests"
} catch { $failed++; "$(Get-Date -Format o) FAILED to stop invitations: $($_.Exception.Message)" }
if ($failed) { "FAILED: $failed calls were refused, so read the lines above" } else { "$($rows.Count) external users are disabled, and invitations are off" }
}
