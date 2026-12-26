& {
$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}'
if ($keep | Where-Object { $_ -notmatch '^[0-9a-f-]{36}$' }) { throw 'Fill in the object IDs of the two emergency accounts and your own first. Nothing was changed.' }
$upns = Get-Content '.\sprayed-accounts.txt' -ErrorAction Stop | ForEach-Object { $_.Trim() } | Where-Object { $_ }
foreach ($u in $upns) {
    $done = 'nothing changed'
    try {
        $id = (Get-MgUser -UserId $u -Property Id -ErrorAction Stop).Id
        if ($id -in $keep) { $line = "KEPT $u, an emergency or responder account" }
        else {
            Update-MgUser -UserId $id -AccountEnabled:$false -ErrorAction Stop
            $done = 'disabled, but sessions NOT revoked'
            Revoke-MgUserSignInSession -UserId $id -ErrorAction Stop | Out-Null
            $line = "disabled and revoked $u"
        }
    } catch { $line = "FAILED $u ($done): $($_.Exception.Message)" }
    "$(Get-Date -Format o) $line" | Tee-Object -FilePath '.\spray-actions.log' -Append
}
}
