$name = '\<name>'      # with its folder, as in the list
$tree = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tree'
if (-not (Get-Item -LiteralPath "$tree$name" -ErrorAction SilentlyContinue)) { throw "There is no task $name in the registry." }
# Only Windows itself may write there. So a task of our own does it, and hands on the rights that it got
$ours = 'IR make visible'
$make = { param($Orders) Register-ScheduledTask -TaskName $ours -User SYSTEM -Force -Action ($Orders | ForEach-Object { New-ScheduledTaskAction -Execute reg.exe -Argument "add `"$($tree -replace ':')$name`" $_ /f" }) | Out-Null }
& $make '/v Index /t REG_DWORD /d 3'
$rights = -join ((Get-Item "$tree\$ours").GetValue('SD') | ForEach-Object { $_.ToString('x2') })
& $make '/v Index /t REG_DWORD /d 3', "/v SD /t REG_BINARY /d $rights"
Start-ScheduledTask -TaskName $ours; Start-Sleep 5; Unregister-ScheduledTask -TaskName $ours -Confirm:$false
$task = Get-ScheduledTask | Where-Object { "$($_.TaskPath)$($_.TaskName)" -eq $name }
if ($task) { $task | Disable-ScheduledTask; $task | Stop-ScheduledTask } else { "$name still hides. Rebuild this machine." }
