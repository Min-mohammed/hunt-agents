$controllers = (Get-ADDomainController -Filter *).HostName
Invoke-Command -ComputerName $controllers -FilePath .\machine-close.ps1
