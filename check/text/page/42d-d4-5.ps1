$target = '<controller>'
foreach ($port in 22, 3389, 5985, 5986) { '{0}: {1}' -f $port, (Test-NetConnection $target -Port $port -WarningAction SilentlyContinue).TcpTestSucceeded }
Get-Service -ComputerName $target -Name Netlogon
