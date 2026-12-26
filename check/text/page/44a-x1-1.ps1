Set-Service IAS -StartupType Disabled
Stop-Service IAS -Force
Get-Service IAS | Select-Object Name, Status, StartType
# Undo: Set-Service IAS -StartupType Automatic; Start-Service IAS
