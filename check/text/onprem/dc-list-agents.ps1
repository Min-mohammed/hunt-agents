& {
# Lists what runs on every domain controller and doesn't come with Windows, the agents that can run commands, and programs in places where attackers hide them. Changes nothing.
$File = '.\controller-programs.csv'      # the whole list is saved here

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$work = {
    # From Microsoft, and able to run commands or to read everything on the disk
    $agents = 'WindowsAzureGuestAgent|RdAgent|himds|GCArcService|ExtensionService|CcmExec|HealthService|MMAExtensionHeartbeatService|AzureMonitorAgent|DPMRA|obengine'
    # From Microsoft too, and they run whatever they are told
    $tools  = 'cmd|powershell|pwsh|rundll32|regsvr32|mshta|wscript|cscript|msiexec|wmic|bitsadmin|certutil|forfiles|installutil|msbuild|regasm|regsvcs|schtasks|conhost|bash|wsl'
    $known  = @(      # what Windows itself tells them
        'msiexec\.exe"? /V$'
        'rundll32\.exe %systemroot%\\system32\\pla\.dll,PlaHost "Server Manager Performance Monitor" "\$\(Arg0\)"$'
    ) -join '|'
    # Windows' own scripts, with the orders that Windows gives them. For these it counts whether somebody changed the script
    $scripts = @(
        'cmd\.exe /d /c %systemroot%\\system32\\(silcollector\.cmd|hpatchmonTask\.cmd)(?: configure| publish)?$'
        'cscript\.exe /B /nologo %systemroot%\\system32\\(calluxxprovider\.vbs)(?: \$\(Arg\d\))*$'
        'powershell\.exe .*"& %windir%\\system32\\(WindowsPowerShell\\v1\.0\\Modules\\SmbShare\\DisableUnusedSmb1\.ps1) -Scenario \w+"$'
    )
    $makers = @{}; $locked = 'LOCKED, so nobody can tell'
    $away = '^[\\/]{2}(?![?.][\\/][a-z]:)'      # a program on another computer. Opening it would sign you in over there, and that computer can be the attacker's
    function Get-Program([string] $Line) { if ($Line -match '^\s*"([^"]+)"' -or $Line -match '^\s*(.+?\.(exe|sys|dll|cmd|bat|ps1|vbs))(\s|$)') { [Environment]::ExpandEnvironmentVariables($Matches[1]) -replace '^\\SystemRoot', $env:SystemRoot -replace '^\\\?\?\\', '' -replace '^(?i)system32', "$env:SystemRoot\system32" } }
    function Get-Maker([string] $File) {
        if (-not $File) { return 'file not found' }
        if ($File -eq $locked) { return $locked }
        if ($File -match $away) { return 'NOT OPENED, because it may be on another computer' }
        if (-not (Test-Path -LiteralPath $File -ErrorAction SilentlyContinue)) {      # it isn't there, or it is in a folder that you may not open
            $why = try { [void] [IO.File]::GetAttributes($File) } catch { $_.Exception.InnerException }
            return $(if ($why -is [UnauthorizedAccessException]) { $locked } else { 'file not found' })
        }
        if (-not $makers[$File]) {
            $s  = try { Get-AuthenticodeSignature -LiteralPath $File -ErrorAction Stop } catch { $null }      # it stops at a file that you may not read
            $by = "$($s.SignerCertificate.Subject)"
            $makers[$File] = if (-not $s) { $locked } elseif ("$($s.Status)" -ne 'Valid') { "NOT SIGNED ($($s.Status))" }
                elseif ($by -match 'Hardware Compatibility') { "$((Get-Item -LiteralPath $File -Force).VersionInfo.CompanyName), checked by Microsoft" }      # a driver of another company
                elseif ($by -match 'O="?([^",]+)') { $Matches[1] } else { $by }
        }
        $makers[$File]
    }
    function New-Row([string] $Kind, [string] $Name, [string] $State, [string] $As, [string] $Line, [string] $File) { [pscustomobject]@{ Kind = $Kind; Name = $Name; State = $State; As = $As; Line = $Line; File = $File } }
    $items = @(
        foreach ($s in Get-CimInstance Win32_Service) {
            $file = Get-Program $s.PathName; $line = $s.PathName
            if ($file -eq "$env:SystemRoot\system32\svchost.exe") {      # this kind of service is a DLL, and its name is in the registry
                $key = "HKLM:\SYSTEM\CurrentControlSet\Services\$($s.Name)"
                $no  = $null
                $dll = @(foreach ($at in "$key\Parameters", $key) { (Get-ItemProperty -LiteralPath $at -Name ServiceDll -ErrorAction SilentlyContinue -ErrorVariable +no).ServiceDll })[0]
                if ($dll) { $file = [Environment]::ExpandEnvironmentVariables($dll); $line = "$file, inside svchost.exe" }
                elseif ($no | Where-Object { $_.Exception -is [Security.SecurityException] -or $_.Exception -is [UnauthorizedAccessException] }) { $file = $locked; $line = "a DLL inside svchost.exe. Its name is locked in the registry: $key" }
            }
            New-Row 'service' $s.Name $s.State $s.StartName $line $file
        }
        foreach ($s in Get-CimInstance Win32_SystemDriver | Where-Object State -eq 'Running') { New-Row 'driver' $s.Name $s.State 'kernel' $s.PathName (Get-Program $s.PathName) }
        $tasks = @(Get-ScheduledTask); $seen = @{}; foreach ($t in $tasks) { $seen["$($t.TaskPath)$($t.TaskName)"] = $true }
        foreach ($t in $tasks | Where-Object State -ne 'Disabled') {
            $as = if ($t.Principal.UserId) { $t.Principal.UserId } else { $t.Principal.GroupId }
            foreach ($a in $t.Actions) {
                if ($a.Execute) {
                    $file = [Environment]::ExpandEnvironmentVariables($a.Execute.Trim(' "'))
                    if ($file -notmatch $away -and -not (Test-Path -LiteralPath $file -PathType Leaf)) { $file = (Get-Command $file -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
                    # rundll32 with one of Windows' own files and no further orders does what that file does
                    if ($file -like '*\rundll32.exe' -and $a.Arguments -match '^\s*(?:/d )?"?(?:%(?:windir|systemroot)%\\system32\\)?([\w.]+\.dll)"?,\w+$') { $file = "$env:SystemRoot\system32\$($Matches[1])" }
                    $line = "$($a.Execute) $($a.Arguments)".Trim()
                    foreach ($s in $scripts) { if ($line -match $s) { $file = "$env:SystemRoot\system32\$($Matches[1])" } }
                    New-Row 'task' "$($t.TaskPath)$($t.TaskName)" $t.State $as $line $file
                } elseif ($a.ClassId) {      # this kind of task is a class, and its file is in the registry
                    $file = @(foreach ($k in 'InprocServer32', 'LocalServer32') { (Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\Classes\CLSID\{$($a.ClassId.Trim('{}'))}\$k" -ErrorAction SilentlyContinue).'(default)' })[0]
                    if (-not $file -and $t.TaskPath -like '\Microsoft\*') { continue }      # part of Windows, started by another service
                    $file = Get-Program $file; if ($file -and $file -notlike '*\*') { $file = "$env:SystemRoot\system32\$file" }
                    New-Row 'task' "$($t.TaskPath)$($t.TaskName)" $t.State $as "class $($a.ClassId) in $file" $file
                }
            }
        }
        # A task can hide from Windows' own commands. The registry still has it, with something behind its name. Names with nothing behind them are left over from Windows
        $cache = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache'
        foreach ($k in Get-ChildItem "$cache\Tree" -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.GetValue('Id') -and (Test-Path "$cache\Tasks\$($_.GetValue('Id'))") }) {
            $name = $k.Name -replace '^.*\\TaskCache\\Tree'
            if ($seen[$name]) { continue }
            $line = try { @(([xml] (Get-Content -LiteralPath "$env:SystemRoot\System32\Tasks$name" -Raw -ErrorAction Stop)).Task.Actions.Exec | ForEach-Object { "$($_.Command) $($_.Arguments)".Trim() }) -join '; ' } catch { "not known, because its file can't be read: $env:SystemRoot\System32\Tasks$name" }
            New-Row 'HIDDEN task' $name 'not in the usual list' '' $line ''
        }
        # Programs and scripts that wait for an event. They usually stand in root/subscription, but any other place in WMI will do
        $spaces = @('root')
        for ($n = 0; $n -lt $spaces.Count; $n++) { $spaces += @(Get-CimInstance -Namespace $spaces[$n] -ClassName __NAMESPACE -ErrorAction SilentlyContinue | ForEach-Object { "$($spaces[$n])/$($_.Name)" }) }
        foreach ($space in $spaces) {
            $no = $null
            foreach ($c in Get-CimInstance -Namespace $space -ClassName __EventConsumer -ErrorAction SilentlyContinue -ErrorVariable no) {
                if ($space -eq 'root/subscription' -and $c.CimClass.CimClassName -eq 'NTEventLogEventConsumer') { continue }      # this kind only writes to the event log. Windows has one itself
                New-Row 'WMI' $c.Name "waits for an event, in $space" 'SYSTEM' (@($c.ExecutablePath, $c.CommandLineTemplate, $c.ScriptFileName, $c.ScriptText, $c.Filename, $c.Text | Where-Object { $_ }) -join ' ')
            }
            if ($no | Where-Object { $_.CategoryInfo.Category -eq 'PermissionDenied' }) { New-Row 'WMI' $space 'locked' '' 'not known, because you may not look into this place' }
        }
        $lsa = 'HKLM:\SYSTEM\CurrentControlSet\Control\Lsa'
        foreach ($p in @('password filter', $lsa, 'Notification Packages'), @('sign-in package', $lsa, 'Security Packages'), @('sign-in package', "$lsa\OSConfig", 'Security Packages'), @('sign-in package', $lsa, 'Authentication Packages')) {
            foreach ($n in (Get-ItemProperty -LiteralPath $p[1] -ErrorAction SilentlyContinue).($p[2])) { $n = "$n".Trim('" '); if ($n) { $n = $n -replace '\.dll$'; New-Row $p[0] $n 'loaded at start' 'SYSTEM' "$n.dll" $(if ($n -like '*\*') { "$n.dll" } else { "$env:SystemRoot\system32\$n.dll" }) } }
        }
        foreach ($at in 'InternalParameters', 'Parameters') {      # Windows moved it to the first of these with the updates of October 2021
            $dns = (Get-ItemProperty -LiteralPath "HKLM:\SYSTEM\CurrentControlSet\Services\DNS\$at" -ErrorAction SilentlyContinue).ServerLevelPluginDll
            if ($dns) { New-Row 'DNS add-on' 'ServerLevelPluginDll' "loaded at start, in $at" 'SYSTEM' $dns $dns }
        }
        foreach ($c in Get-CimInstance Win32_StartupCommand) { New-Row 'at sign-in' $c.Name $c.Location $c.User $c.Command (Get-Program $c.Command) }
    )
    foreach ($i in $items) {
        $maker = if ($i.Kind -eq 'WMI') { 'somebody made this one' } elseif ($i.Kind -eq 'HIDDEN task') { 'somebody hid this one' } else { Get-Maker $i.File }
        $tool  = $i.File -match "\\($tools)\.exe$" -and $i.Line -notmatch $known
        $own   = $i.Kind -eq 'task' -and $i.Name -notlike '\Microsoft\*'   # a task somebody made can start a Microsoft program with orders of their own
        if ($maker -notmatch '^Microsoft' -or $own -or $tool -or $i.Kind -eq 'DNS add-on' -or $i.Name -match "^($agents)$" -or ($i.Name -eq 'Sense' -and $i.State -eq 'Running')) {
            [pscustomobject]@{ Controller = $env:COMPUTERNAME; Kind = $i.Kind; Name = $i.Name; State = $i.State; RunsAs = $i.As; Maker = $(if ($tool) { "$maker. It runs whatever it is told" } else { $maker }); Runs = $i.Line }
        }
    }
}
$here, $others = @(Get-ADDomainController -Filter * | ForEach-Object { $_.HostName }).Where({ $_ -like "$env:COMPUTERNAME.*" }, 'Split')
$near = @(); $far = @()
$list = @(
    if ($here) {      # one thing that can't be read must not hide the rest, here as on the others
        $ErrorActionPreference = 'Continue'
        try { & $work 2>&1 | ForEach-Object { if ($_ -is [Management.Automation.ErrorRecord]) { $near += $_ } else { $_ } } } catch { $near += $_ }
        $ErrorActionPreference = 'Stop'
    }
    if ($others) { Invoke-Command -ComputerName $others -ScriptBlock $work -ThrottleLimit 100 -ErrorAction SilentlyContinue -ErrorVariable far | Select-Object Controller, Kind, Name, State, RunsAs, Maker, Runs }
)
$list | Export-Csv $File -NoTypeInformation -Encoding UTF8
$list | Group-Object Kind, Name, Maker, Runs | Sort-Object Count, Name | ForEach-Object {      # what only one controller has comes first
    $on = @($_.Group | ForEach-Object { $_.Controller } | Select-Object -Unique); $p = $_.Group[0]
    [pscustomobject]@{ On = $(if ($on.Count -le 3) { $on -join ', ' } else { "$($on.Count) controllers" }); Kind = $p.Kind; Name = $p.Name; State = $p.State; RunsAs = $p.RunsAs; Maker = $p.Maker; Runs = $p.Runs }
} | Format-List
"$($list.Count) programs to look at, all in $File. What only a few controllers have comes first."
foreach ($p in $near) { Write-Warning "${env:COMPUTERNAME}: look there by hand as well. $($p.Exception.Message)" }
foreach ($p in $far)  { Write-Warning "$(if ($p.OriginInfo.PSComputerName) { $p.OriginInfo.PSComputerName } else { $p.TargetObject }): look there by hand as well. $($p.Exception.Message)" }
}
