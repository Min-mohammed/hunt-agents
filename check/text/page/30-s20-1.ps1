& {
# Lists what starts by itself on this server, and who may administer it. Changes nothing
$since = [datetime]'2026-12-01'      # when the attack began

if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first. Otherwise much of this stays hidden.' }
$to = (New-Item -ItemType Directory ".\$env:COMPUTERNAME-$(Get-Date -Format 'yyyyMMdd-HHmmss')" -ErrorAction Stop).FullName      # each run gets a folder of its own
# 1. Tasks, by the dates of the file behind each one. The date inside a task can be empty
$tasks = Get-ScheduledTask | ForEach-Object {
    $file = Get-Item -LiteralPath "$env:WINDIR\System32\Tasks$($_.TaskPath)$($_.TaskName)" -Force -ErrorAction SilentlyContinue
    [pscustomobject]@{
        Task = "$($_.TaskPath)$($_.TaskName)"; State = $_.State; RunAs = $_.Principal.UserId; Author = $_.Author
        Created = $file.CreationTime; Changed = $file.LastWriteTime
        Action = ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join '; '
    }
}
$tasks | Where-Object { -not $_.Created -or $_.Created -gt $since -or $_.Changed -gt $since } | Export-Csv "$to\tasks.csv" -NoTypeInformation -Encoding UTF8
# 2. Tasks that hide from the list above. Windows itself leaves some names in the registry that have nothing behind them, so those don't count
$cache = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache'
$hidden = Get-ChildItem "$cache\Tree" -Recurse | Where-Object { $_.GetValue('Id') -and (Test-Path "$cache\Tasks\$($_.GetValue('Id'))") } |
    ForEach-Object { $_.Name -replace '^.*\\TaskCache\\Tree' } | Where-Object { $_ -notin $tasks.Task }
Set-Content "$to\hidden-tasks.txt" $(if ($hidden) { $hidden } else { 'none' }) -Encoding UTF8
# 3. Services, and the event that records each new one
Get-CimInstance Win32_Service | Select-Object Name, DisplayName, StartMode, State, StartName, PathName | Export-Csv "$to\services.csv" -NoTypeInformation -Encoding UTF8
Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 7045; StartTime = $since } -ErrorAction SilentlyContinue |
    Select-Object TimeCreated, Message | Export-Csv "$to\new-services.csv" -NoTypeInformation -Encoding UTF8
# 4. Run keys and startup folders
Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, User, Location | Export-Csv "$to\startup.csv" -NoTypeInformation -Encoding UTF8
# 5. WMI consumers: programs and scripts that wait for an event. They usually stand in root/subscription, but any other place in WMI will do. So this looks everywhere
$spaces = @('root')
for ($i = 0; $i -lt $spaces.Count; $i++) { $spaces += @(Get-CimInstance -Namespace $spaces[$i] -ClassName __NAMESPACE -ErrorAction SilentlyContinue | ForEach-Object { "$($spaces[$i])/$($_.Name)" }) }
$spaces | ForEach-Object {
    $space = $_; $no = $null
    $ties  = @(Get-CimInstance -Namespace $space -ClassName __FilterToConsumerBinding -ErrorAction SilentlyContinue)      # which event starts which program
    Get-CimInstance -Namespace $space -ClassName __EventConsumer -ErrorAction SilentlyContinue -ErrorVariable no | ForEach-Object {
        $c = $_
        $when = foreach ($t in $ties | Where-Object { $_.Consumer.Name -eq $c.Name }) { ($t.Filter | Get-CimInstance -ErrorAction SilentlyContinue).Query }
        [pscustomobject]@{ Place = $space; Kind = $c.CimClass.CimClassName; Name = $c.Name; Runs = @($c.ExecutablePath, $c.CommandLineTemplate, $c.ScriptFileName, $c.ScriptText, $c.Filename, $c.Text | Where-Object { $_ }) -join ' '; When = @($when) -join ' | ' }
    }
    if ($no | Where-Object { $_.CategoryInfo.Category -eq 'PermissionDenied' }) { [pscustomobject]@{ Place = $space; Kind = 'LOCKED'; Name = ''; Runs = 'You may not look here'; When = '' } }
} | Export-Csv "$to\wmi.csv" -NoTypeInformation -Encoding UTF8
# 6. Local administrators, by the group's fixed ID, because its name differs by language. (Get-LocalGroupMember stops at an account that no longer exists)
$group = [ADSI] "WinNT://$env:COMPUTERNAME/$((Get-LocalGroup -SID 'S-1-5-32-544').Name),group"
$group.psbase.Invoke('Members') | ForEach-Object {
    $sid  = New-Object Security.Principal.SecurityIdentifier ([byte[]] $_.GetType().InvokeMember('objectSid', 'GetProperty', $null, $_, $null)), 0
    $name = try { $sid.Translate([Security.Principal.NTAccount]).Value } catch { 'no name: deleted, or from Entra ID' }
    [pscustomobject]@{ Name = $name; SID = "$sid" }
} | Export-Csv "$to\local-admins.csv" -NoTypeInformation -Encoding UTF8
"Everything is in $to"
}
