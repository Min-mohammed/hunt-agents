$target = '<workstation>'
foreach ($port in 135, 445, 3389, 5985) { '{0}: {1}' -f $port, (Test-NetConnection $target -Port $port -WarningAction SilentlyContinue).TcpTestSucceeded }
