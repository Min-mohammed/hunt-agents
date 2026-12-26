$services = 'SMS_SITE_COMPONENT_MANAGER', 'SMS_EXECUTIVE', 'WsusService'
Get-Service $services -ErrorAction SilentlyContinue | Set-Service -StartupType Disabled      # first all of them, so that none starts again
Get-Service $services -ErrorAction SilentlyContinue | Where-Object { $_.Status -notin 'Stopped', 'StopPending' } | ForEach-Object { $_.Stop() }
# Run the last line again until each one says Stopped. SMS_EXECUTIVE can take some minutes
Get-Service $services -ErrorAction SilentlyContinue | Select-Object Name, Status, StartType
