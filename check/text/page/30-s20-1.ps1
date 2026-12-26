$since = [datetime]'2026-12-01'
# 1. Tasks, by the dates of the file behind each one. The date inside a task can be empty
$tasks = Get-ScheduledTask | ForEach-Object {
    $file = Get-Item -LiteralPath "$env:WINDIR\System32\Tasks$($_.TaskPath)$($_.TaskName)" -Force -ErrorAction SilentlyContinue
    [pscustomobject]@{
        Task = "$($_.TaskPath)$($_.TaskName)"; State = $_.State; RunAs = $_.Principal.UserId; Author = $_.Author
        Created = $file.CreationTime; Changed = $file.LastWriteTime
        Action = ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join '; '
    }
}
$tasks | Where-Object { -not $_.Created -or $_.Created -gt $since -or $_.Changed -gt $since } | Export-Csv '.\tasks.csv' -NoTypeInformation
# 2. Tasks that hide from the list above. Windows itself leaves some names in the registry that have nothing behind them, so those don't count
$cache = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache'
Get-ChildItem "$cache\Tree" -Recurse | Where-Object { $_.GetValue('Id') -and (Test-Path "$cache\Tasks\$($_.GetValue('Id'))") } |
    ForEach-Object { $_.Name -replace '^.*\\TaskCache\\Tree' } | Where-Object { $_ -notin $tasks.Task } | Set-Content '.\hidden-tasks.txt'
# 3. Services, and the event that records each new one
Get-CimInstance Win32_Service | Select-Object Name, DisplayName, StartMode, State, StartName, PathName | Export-Csv '.\services.csv' -NoTypeInformation
Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 7045; StartTime = $since } -ErrorAction SilentlyContinue |
    Select-Object TimeCreated, Message | Export-Csv '.\new-services.csv' -NoTypeInformation
# 4. Run keys, startup folders and WMI subscriptions
Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, User, Location | Export-Csv '.\startup.csv' -NoTypeInformation
Get-CimInstance -Namespace root/subscription -ClassName __EventConsumer | Select-Object * | Export-Csv '.\wmi-consumers.csv' -NoTypeInformation
# 5. Local administrators, by the group's fixed ID, because its name differs by language. (Get-LocalGroupMember stops at an account that no longer exists)
$group = [ADSI] "WinNT://$env:COMPUTERNAME/$((Get-LocalGroup -SID 'S-1-5-32-544').Name),group"
$group.psbase.Invoke('Members') | ForEach-Object {
    $sid  = New-Object Security.Principal.SecurityIdentifier ([byte[]] $_.GetType().InvokeMember('objectSid', 'GetProperty', $null, $_, $null)), 0
    $name = try { $sid.Translate([Security.Principal.NTAccount]).Value } catch { 'no name: deleted, or from Entra ID' }
    [pscustomobject]@{ Name = $name; SID = "$sid" }
} | Export-Csv '.\local-admins.csv' -NoTypeInformation
