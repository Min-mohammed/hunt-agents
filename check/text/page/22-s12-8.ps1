& {
$ErrorActionPreference = 'Stop'
$save = '.\administrators-before.csv'
$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}'
if ($keep | Where-Object { $_ -notmatch '^[0-9a-f-]{36}$' }) { throw 'Fill in the object IDs of the two emergency accounts and your own first. Nothing was changed.' }
$split = if ("$(Get-Content '.\privileged-holders.csv' -TotalCount 1)" -like '*;*') { ';' } else { ',' }      # Excel saves with semicolons in many countries
$ids  = @(Import-Csv '.\privileged-holders.csv' -Delimiter $split -ErrorAction Stop | Where-Object { $_.Type -eq '#microsoft.graph.user' -and $_.PrincipalId -notin $keep } | ForEach-Object { $_.PrincipalId } | Select-Object -Unique)
if (-not $ids) { throw 'No user in privileged-holders.csv apart from the ones you keep. Nothing was changed.' }
# Save who was on. What an earlier run saved stays as it is, and only accounts that are new are added
$saved = @(if (Test-Path $save) { Import-Csv $save -ErrorAction Stop })
$new   = @(foreach ($id in $ids | Where-Object { $_ -notin $saved.Id }) {
    try { Get-MgUser -UserId $id -Property Id, UserPrincipalName, AccountEnabled, OnPremisesSyncEnabled -ErrorAction Stop | Select-Object Id, UserPrincipalName, AccountEnabled, OnPremisesSyncEnabled }
    catch { "FAILED $id was not read, so nothing was changed: $($_.Exception.Message)" | Out-Host }
})
if ($new) { $new | Export-Csv $save -Append -NoTypeInformation -ErrorAction Stop }
"$($new.Count) accounts added to $save, $($saved.Count) were in it already"
Update-MgPolicyAuthorizationPolicy -BodyParameter @{ allowedToUseSSPR = $false } -ErrorAction Stop
$good = 0
foreach ($u in $saved + $new | Where-Object { $_.Id -in $ids }) {
    $no = @(); $why = ''
    try { Update-MgUser -UserId $u.Id -AccountEnabled:$false -ErrorAction Stop } catch { $no += 'NOT switched off'; $why += " $($_.Exception.Message)" }
    try { Update-MgUser -UserId $u.Id -BodyParameter @{ passwordProfile = @{ password = [guid]::NewGuid().Guid + 'aA1!'; forceChangePasswordNextSignIn = $true } } -ErrorAction Stop } catch { $no += 'password NOT reset'; $why += " $($_.Exception.Message)" }
    try { Revoke-MgUserSignInSession -UserId $u.Id -ErrorAction Stop | Out-Null } catch { $no += 'sessions NOT ended'; $why += " $($_.Exception.Message)" }
    if ($no) { "$(Get-Date -Format o) FAILED $($u.UserPrincipalName) $($u.Id): $($no -join ', ').$why" }
    else { $good++; "$(Get-Date -Format o) off, reset and signed out: $($u.UserPrincipalName) $($u.Id)$(if ("$($u.AccountEnabled)" -ne 'True') { ' (it was off before)' })" }
    if ("$($u.OnPremisesSyncEnabled)" -eq 'True') { "  ALSO in Active Directory: this account is synced, so disable it and reset its password there" }
}
"$good of $($ids.Count) done. $($ids.Count - $good) FAILED"
}
