Stop-Service CertSvc
Set-Service CertSvc -StartupType Disabled
Get-Service CertSvc | Select-Object Status, StartType
