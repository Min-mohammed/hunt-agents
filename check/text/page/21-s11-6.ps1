Get-MgUserRegisteredDevice -UserId '{{USER_ID}}' -All | ForEach-Object {
    $name = "$($_.AdditionalProperties.displayName) $($_.Id)"
    try {
        Update-MgDevice -DeviceId $_.Id -AccountEnabled:$false -ErrorAction Stop
        "disabled $name"
        if ($_.AdditionalProperties.trustType -eq 'ServerAd') { "  ALSO disable its computer account in Active Directory, or the next sync turns it back on" }
    } catch { "FAILED $name : $($_.Exception.Message)" }
}
