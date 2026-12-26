Stop-Service ADSync
Set-Service ADSync -StartupType Disabled
Get-Service ADSync | Select-Object Status, StartType
