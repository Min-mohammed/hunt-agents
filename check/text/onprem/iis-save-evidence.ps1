& {
$To          = 'C:\IR'     # where the copy goes. A disk that you can take away is better
$Days        = 30          # how many days of web logs to take
$FileServers = @()         # if a site has its folder or its log on a file server of yours, the name of that server: 'files01'
$Run         = $false      # $false only shows how much it is. $true copies

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. The IIS module needs it.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
$disk = [IO.Path]::GetPathRoot([IO.Path]::GetFullPath($To))
if ($disk -notmatch '^[A-Z]:' -or -not (Test-Path $disk)) { throw "This server has no disk $disk. Change `$To to a folder on one that it has." }
Import-Module WebAdministration
netsh http flush logbuffer | Out-Null      # the web log is up to a minute behind until this
$since = (Get-Date).AddDays(-$Days)
$sites = @(Get-ChildItem IIS:\Sites)
$full  = { param($Path) $p = [Environment]::ExpandEnvironmentVariables("$Path"); if ($p) { try { [IO.Path]::GetFullPath($p) } catch { $p } } }      # an impossible path stays as it is
# The other computer that a path leads to, if you didn't name it above. Opening it would sign you in over there, and it can be the attacker's
function Get-Away([string] $Path) {
    $p = [Environment]::ExpandEnvironmentVariables($Path)
    if ($p -and $p -notmatch '^[\\/]{2}') { $p = "$((Get-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue).Target)" -replace '^UNC\\', '\\' }      # a link can lead there too
    if ($p -match '^[\\/]{2,}(?![?.][\\/][a-z]:)(?:[?.][\\/]UNC[\\/])?([^\\/]*)' -and $Matches[1] -notin $FileServers) { $Matches[1] }
}

# What an update, a restart or a clean-up can take away
$places = @(
    foreach ($s in $sites) { [pscustomobject]@{ Name = "web-log-$($s.Name)"; Path = "$("$(& $full $s.logFile.directory)".TrimEnd('\'))\W3SVC$($s.id)"; All = $false } }
    [pscustomobject]@{ Name = 'refused-requests'; Path = "$env:windir\System32\LogFiles\HTTPERR"; All = $false }
    foreach ($d in Get-Item "$env:windir\Microsoft.NET\Framework*\v*\Temporary ASP.NET Files") { [pscustomobject]@{ Name = "compiled-$($d.Parent.Parent.Name)-$($d.Parent.Name)"; Path = $d.FullName; All = $true } }
    foreach ($d in Get-Item "$env:windir\Microsoft.NET\Framework*\v*\CONFIG") { [pscustomobject]@{ Name = "net-settings-$($d.Parent.Parent.Name)-$($d.Parent.Name)"; Path = $d.FullName; All = $true } }
    [pscustomobject]@{ Name = 'iis-settings'; Path = "$env:windir\System32\inetsrv\config"; All = $true }
    [pscustomobject]@{ Name = 'tasks'; Path = "$env:windir\System32\Tasks"; All = $true }
)
# An application or a virtual directory can have its folder outside the one of its site
$folders = @(Get-WebConfiguration '/system.applicationHost/sites/site/application/virtualDirectory' -PSPath 'MACHINE/WEBROOT/APPHOST' | ForEach-Object { & $full $_.physicalPath } | Sort-Object -Unique)
$left    = @($folders + @($places | ForEach-Object { $_.Path }) | Where-Object { Get-Away $_ })
$folders = @($folders | Where-Object { $_ -notin $left })
$places  = @($places | Where-Object { $_.Path -notin $left })
$gone    = @($places | Where-Object { -not (Test-Path -LiteralPath $_.Path -ErrorAction SilentlyContinue) })
$places  = @($places | Where-Object { $gone -notcontains $_ })
$size = 0
foreach ($p in $places) {
    $files = @(Get-ChildItem -LiteralPath $p.Path -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $p.All -or $_.LastWriteTime -gt $since })
    $mb = [math]::Round(($files | Measure-Object Length -Sum).Sum / 1MB, 1); $size += $mb
    '{0,-40} {1,6} files {2,8} MB' -f $p.Name, $files.Count, $mb
}
foreach ($g in $gone) { "$($g.Name): there is no folder $($g.Path)" }
if ($gone) { 'A site has none when nobody visited it yet, when it keeps no log, or when somebody removed it.' }
foreach ($g in $left | Group-Object { Get-Away $_ }) { "NOT OPENED, on another computer: $($g.Group -join ', '). Is '$($g.Name)' yours? Then put that name into `$FileServers and run this again" }
$logs  = 'System', 'Application', 'Security', 'Microsoft-Windows-PowerShell/Operational', 'Windows PowerShell', 'Microsoft-Windows-TaskScheduler/Operational', 'Microsoft-Windows-Windows Defender/Operational', 'Microsoft-Windows-WMI-Activity/Operational'
$logs  = @($logs | Where-Object { Get-WinEvent -ListLog $_ -ErrorAction SilentlyContinue })
$size += [math]::Round(($logs | ForEach-Object { (Get-WinEvent -ListLog $_).FileSize } | Measure-Object -Sum).Sum / 1MB, 1)
$free  = [math]::Round((New-Object IO.DriveInfo $disk).AvailableFreeSpace / 1MB)
"All together, with the event logs: $size MB. Free on that disk: $free MB"
if ($size + 1024 -gt $free) { throw "That leaves less than 1 GB free. Choose another disk with `$To." }
if (-not $Run) { 'Practice run. Nothing was copied.'; return }

$here = Join-Path $To "$env:COMPUTERNAME-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
New-Item $here -ItemType Directory -Force | Out-Null
icacls $here /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' | Out-Null      # the settings hold secrets, so administrators only

function Get-Owned($All) {      # every program with its account, apart from LSASS. That one keeps the passwords, and to Defender opening it looks like a theft
    $not = ($All | Where-Object { $_.Name -eq 'lsass.exe' } | Sort-Object CreationDate | Select-Object -First 1).ProcessId      # the oldest is the real one. A program that borrows its name starts later
    Get-Process -IncludeUserName -Id @(Get-Process | Where-Object { $_.Id -ne $not } | ForEach-Object { $_.Id }) -ErrorAction SilentlyContinue
}
# What runs now comes first, because it changes while you copy
$lists = [ordered]@{
    'processes.csv'       = { $owner = @{}; $all = @(Get-CimInstance Win32_Process); Get-Owned $all | ForEach-Object { $owner[[int] $_.Id] = $_.UserName }
                              $all | Select-Object ProcessId, ParentProcessId, Name, CreationDate, @{ n = 'Account'; e = { $owner[[int] $_.ProcessId] } }, ExecutablePath, CommandLine }
    'connections.csv'     = { Get-NetTCPConnection | Select-Object LocalAddress, LocalPort, RemoteAddress, RemotePort, State, OwningProcess, CreationTime }
    'names-looked-up.csv' = { Get-DnsClientCache | Select-Object Entry, Data, TimeToLive }
    'services.csv'        = { Get-CimInstance Win32_Service | Select-Object Name, State, StartMode, StartName, PathName }
}
$missed = @()      # one that doesn't work must not stop the rest
foreach ($l in $lists.Keys) { try { & $lists[$l] | Export-Csv "$here\$l" -NoTypeInformation -Encoding UTF8 } catch { $missed += "$l ($($_.Exception.Message))" } }
try { $mp = Get-MpPreference; $mp.ExclusionPath + $mp.ExclusionProcess + $mp.ExclusionExtension | Set-Content "$here\defender-ignores.txt" -Encoding UTF8 } catch { "Defender didn't answer, so its list of exceptions is missing" }

foreach ($p in $places) {
    $copy = Join-Path $here ($p.Name -replace '[^\w.-]', '_')
    $age  = if (-not $p.All) { "/MAXAGE:$($Days + 1)" }
    # Twice: as a backup program it can read what is locked by permissions, and without that a log that is still being written
    $code = foreach ($how in '/B', $null) { robocopy $p.Path $copy /E $how /COPY:DAT /DCOPY:T /R:0 /W:0 /XJ /NP /NFL /NDL /NJH /NJS $age | Out-Null; $LASTEXITCODE }
    $lost = @(Get-ChildItem -LiteralPath $p.Path -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { ($p.All -or $_.LastWriteTime -gt $since) -and -not (Test-Path -LiteralPath ($copy + $_.FullName.Substring($p.Path.Length))) })
    if ($lost) { $missed += $lost.FullName } elseif (($code | Measure-Object -Minimum).Minimum -ge 8) { $missed += $p.Path }
}
foreach ($l in $logs) { wevtutil epl $l (Join-Path $here "$($l -replace '[^\w.-]', '_').evtx"); if ($LASTEXITCODE) { $missed += $l } }
# The settings files, under their own paths
$closed = @()
foreach ($d in $folders) {
    # This doesn't go through links, so name each one
    $missed += @(Get-ChildItem -LiteralPath $d -Recurse -Force -Attributes ReparsePoint -ErrorAction SilentlyContinue | Where-Object { $_.LinkType -in 'SymbolicLink', 'Junction' -and ($_.PSIsContainer -or $_.Name -eq 'web.config') } | ForEach-Object { "$($_.FullName), a link to $($_.Target -replace '^UNC\\', '\\')" })
    foreach ($f in Get-ChildItem -LiteralPath $d -Recurse -Force -Filter web.config -ErrorAction SilentlyContinue -ErrorVariable no | Where-Object { $_.LinkType -ne 'SymbolicLink' }) {
        try {
            $place = Join-Path "$here\settings" ($f.DirectoryName -replace '[:?]').TrimStart('\')
            New-Item $place -ItemType Directory -Force | Out-Null; Copy-Item -LiteralPath $f.FullName $place
        } catch { $missed += $f.FullName }
    }
    $closed += @($no | ForEach-Object { if ("$($_.TargetObject)" -match '\\') { "$($_.TargetObject)" } else { $d } })      # for a disk that is gone, Windows only gives its letter
}
$missed += @($closed | Sort-Object -Unique) + $left
$all  = @(Get-ChildItem -LiteralPath $here -Recurse -File -Force -ErrorAction SilentlyContinue -ErrorVariable long)
$hash = @($all | Get-FileHash -ErrorAction SilentlyContinue)
$hash | Select-Object Hash, Path | Export-Csv "$here\hashes.csv" -NoTypeInformation -Encoding UTF8
if ($long -or $hash.Count -lt $all.Count) { "NOTE: some of the copies have no hash. Their path is too long for that. The copies are there" }
"`nSaved in $here"
if ($missed) { "NOT COMPLETE. Copy these by hand, $($missed.Count) in all:"; $missed | Select-Object -First 30 | ForEach-Object { "   $_" } }
'It holds passwords and keys from the settings files. Move it to a safe place, away from this server.'
}
