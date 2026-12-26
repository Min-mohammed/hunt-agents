Invoke-Command -ComputerName $controllers { Unregister-ScheduledTask -TaskName 'IR close remote-control undo' -Confirm:$false }
