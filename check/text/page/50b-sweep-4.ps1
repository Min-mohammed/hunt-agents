& {
$ErrorActionPreference = 'Stop'
Connect-SPOService -Url 'https://<tenant>-admin.sharepoint.com'
$now = Get-SPOTenant -ErrorAction Stop
if (-not (Test-Path '.\spo-sharing-before.json')) {
    $now | Select-Object @{ n = 'SharingCapability'; e = { "$($_.SharingCapability)" } }, @{ n = 'OneDriveSharingCapability'; e = { "$($_.OneDriveSharingCapability)" } }, ExternalUserExpirationRequired, ExternalUserExpireInDays |
        ConvertTo-Json | Out-File '.\spo-sharing-before.json' -ErrorAction Stop
} else { 'spo-sharing-before.json exists already. It is your way back, so it was kept.' }
if ("$($now.SharingCapability)" -eq 'ExternalUserAndGuestSharing') { Set-SPOTenant -SharingCapability ExternalUserSharingOnly -ErrorAction Stop }
else { "Sharing is $($now.SharingCapability), so Anyone links are off already. Not changed." }
if (-not $now.ExternalUserExpirationRequired -or $now.ExternalUserExpireInDays -gt 30) { Set-SPOTenant -ExternalUserExpirationRequired $true -ExternalUserExpireInDays 30 -ErrorAction Stop }
else { "Guests expire after $($now.ExternalUserExpireInDays) days already. Not changed." }
Get-SPOTenant | Format-List SharingCapability, OneDriveSharingCapability, ExternalUserExpirationRequired, ExternalUserExpireInDays
}
