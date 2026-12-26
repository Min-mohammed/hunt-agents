Connect-VIServer '<vcenter-or-host>'
New-Snapshot -VM '<vm>' -Name "IR $(Get-Date -Format 'yyyy-MM-dd HH-mm')" -Memory -Quiesce:$false
