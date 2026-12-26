$services = 'SMS_EXECUTIVE', 'SMS_SITE_COMPONENT_MANAGER', 'WsusService'
Get-Service $services -ErrorAction SilentlyContinue | ForEach-Object { Stop-Service $_ -Force; Set-Service $_.Name -StartupType Disabled }
Get-Service $services -ErrorAction SilentlyContinue | Select-Object Name, Status, StartType
