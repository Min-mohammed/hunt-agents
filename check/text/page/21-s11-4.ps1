& {
$ErrorActionPreference = 'Stop'
$id = '{{USER_ID}}'; $now = Get-Date -Format 'yyyyMMdd-HHmmss'
Get-MgUserAuthenticationMethod -UserId $id -All -ErrorAction Stop | ForEach-Object {
    [pscustomobject]@{ Id = $_.Id; Type = $_.AdditionalProperties.'@odata.type'; Name = $_.AdditionalProperties.displayName; Created = $(if ($_.CreatedDateTime) { $_.CreatedDateTime } else { $_.AdditionalProperties.createdDateTime }) }
} | Tee-Object -Variable methods | Format-Table -AutoSize
$methods | Export-Csv ".\methods-$id-$now.csv" -NoTypeInformation
Get-MgUserRegisteredDevice -UserId $id -All -ErrorAction Stop | ForEach-Object {
    $d = $_.AdditionalProperties
    [pscustomobject]@{ Id = $_.Id; Name = $d.displayName; Trust = $d.trustType; Registered = $d.registrationDateTime; DeviceId = $d.deviceId }
} | Tee-Object -Variable devices | Format-Table -AutoSize
if ($devices) { $devices | Export-Csv ".\devices-$id-$now.csv" -NoTypeInformation } else { 'No registered devices.' }
}
