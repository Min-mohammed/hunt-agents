"The log goes back to $((Get-WinEvent -LogName Security -Oldest -MaxEvents 1).TimeCreated)"
# At the screen, by remote desktop, as a service or a task, or with a password that arrived in clear text (8)
$kinds = (2, 4, 5, 7, 8, 10, 11, 12, 13 | ForEach-Object { "Data[@Name='LogonType']=$_" }) -join ' or '
Get-WinEvent -LogName Security -FilterXPath "*[System[EventID=4624 and TimeCreated[timediff(@SystemTime) <= 2592000000]] and EventData[$kinds]]" -ErrorAction SilentlyContinue |
    Where-Object { "$($_.Properties[4].Value)" -match '^S-1-(5-21|12-1)-' } |      # people and services, not Windows itself
    Group-Object { "$($_.Properties[6].Value)\$($_.Properties[5].Value)" } | Sort-Object Count -Descending | Format-Table Count, Name -AutoSize
# Everybody who ever signed in at the screen has a profile, also when the log is too short
Get-CimInstance Win32_UserProfile -Filter 'Special = FALSE' | Sort-Object LastUseTime -Descending |
    Select-Object @{ n = 'Profile'; e = { $sid = $_.SID; try { ([Security.Principal.SecurityIdentifier] $sid).Translate([Security.Principal.NTAccount]).Value } catch { $sid } } }, LastUseTime | Format-Table -AutoSize
Get-CimInstance Win32_Service | Where-Object { $_.StartName -match '\\|@' -and $_.StartName -notmatch '^NT ' } | Format-Table Name, StartName -AutoSize
Get-ScheduledTask | Where-Object { $_.Principal.LogonType -eq 'Password' } | Format-Table TaskPath, TaskName, @{ n = 'User'; e = { $_.Principal.UserId } } -AutoSize
