& {
$Days        = 30       # how far back to look for pages that ASP.NET compiled
$FileServers = @()      # if a site has its folder on a file server of yours, the name of that server: 'files01'

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. The IIS module needs it.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
Import-Module WebAdministration
# The other computer that a path leads to, if you didn't name it above. Opening it would sign you in over there, and it can be the attacker's
function Get-Away([string] $Path) {
    $p = [Environment]::ExpandEnvironmentVariables($Path)
    if ($p -and $p -notmatch '^[\\/]{2}') { $p = "$((Get-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue).Target)" -replace '^UNC\\', '\\' }      # a link can lead there too
    if ($p -match '^[\\/]{2,}(?![?.][\\/][a-z]:)(?:[?.][\\/]UNC[\\/])?([^\\/]*)' -and $Matches[1] -notin $FileServers) { $Matches[1] }
}
function Show($Title, $Rows) { "`n== $Title"; if ($Rows) { ($Rows | Format-Table -AutoSize -Wrap | Out-String -Width 200).Trim() } else { 'none' } }

Show 'Sites' (Get-ChildItem IIS:\Sites | Select-Object Name, State, ApplicationPool, @{ n = 'Address'; e = { $_.bindings.Collection.bindingInformation -join ', ' } }, PhysicalPath)
$all     = @(Get-CimInstance Win32_Process)
$workers = @($all | Where-Object { $_.Name -eq 'w3wp.exe' })
Show 'Worker processes' ($workers | Select-Object ProcessId, @{ n = 'Pool'; e = { if ($_.CommandLine -match '-ap "([^"]+)"') { $Matches[1] } } }, CreationDate)

# Everything a worker started, and everything those started
$started = @(); $look = $workers
while ($look) {
    $next = @(foreach ($p in $look) { $all | Where-Object { $_.ParentProcessId -eq $p.ProcessId -and $_.CreationDate -ge $p.CreationDate -and $_.ProcessId -notin @($started | ForEach-Object { $_.ProcessId }) } })
    $started += $next; $look = $next
}
function Get-Owned($All) {      # every program with its account, apart from LSASS. That one keeps the passwords, and to Defender opening it looks like a theft
    $not = ($All | Where-Object { $_.Name -eq 'lsass.exe' } | Sort-Object CreationDate | Select-Object -First 1).ProcessId      # the oldest is the real one. A program that borrows its name starts later
    Get-Process -IncludeUserName -Id @(Get-Process | Where-Object { $_.Id -ne $not } | ForEach-Object { $_.Id }) -ErrorAction SilentlyContinue
}
# If the program in between has ended, the name of the pool still gives it away
$known   = @($started | ForEach-Object { $_.ProcessId })
$orphans = @(Get-Owned $all | Where-Object { $_.UserName -like 'IIS APPPOOL\*' -and $_.Name -ne 'w3wp' -and $_.Id -notin $known } | ForEach-Object { $_.Id })
$started += @($all | Where-Object { $_.ProcessId -in $orphans })
Show 'Programs that a site started. php-cgi.exe or the program of the site itself can be normal, a command shell is not' ($started | Select-Object ProcessId, ParentProcessId, Name, CreationDate, CommandLine)

$ids = @($workers + $started | ForEach-Object { $_.ProcessId })
Show 'Connections that these opened to other machines' (Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue |
    Where-Object { $_.OwningProcess -in $ids -and $_.RemoteAddress -notin '127.0.0.1', '::1' } | Select-Object OwningProcess, LocalPort, RemoteAddress, RemotePort)

# Modules and filters can see every request of every site. One that somebody planted needs no page, and stays when the server is patched
$locked = 'LOCKED, so nobody can tell'
function Get-Maker([string] $Path) {
    $file = [Environment]::ExpandEnvironmentVariables($Path.Trim('"'))
    if (Get-Away $file) { return 'NOT OPENED, because it is on another computer' }
    if (-not (Test-Path -LiteralPath $file -ErrorAction SilentlyContinue)) {      # it isn't there, or it is in a folder that you may not open
        $why = try { [void] [IO.File]::GetAttributes($file) } catch { $_.Exception.InnerException }
        return $(if ($why -is [UnauthorizedAccessException]) { $locked } else { 'file not found' })
    }
    $s  = try { Get-AuthenticodeSignature -LiteralPath $file -ErrorAction Stop } catch { $null }      # it stops at a file that you may not read
    $by = "$($s.SignerCertificate.Subject)"
    if (-not $s) { $locked } elseif ("$($s.Status)" -ne 'Valid') { "NOT SIGNED ($($s.Status))" } elseif ($by -match 'O="?([^",]+)') { $Matches[1] } else { $by }
}
$filter = @{ Filter = '/system.webServer/isapiFilters/filter'; PSPath = 'MACHINE/WEBROOT/APPHOST' }
$parts  = @(Get-WebGlobalModule | ForEach-Object { [pscustomobject]@{ Kind = 'module'; Name = $_.Name; File = $_.Image } })
$found  = @(Get-WebConfiguration @filter); $broken = @()
foreach ($s in Get-ChildItem IIS:\Sites | Where-Object { -not (Get-Away $_.physicalPath) -and -not (Get-Away "$($_.physicalPath)\web.config") }) { try { $found += @(Get-WebConfiguration @filter -Location $s.Name) } catch { $broken += "IIS can't read the settings of the site $($s.Name), so look there by hand. $($_.Exception.Message)" } }
$parts += @($found | ForEach-Object { [pscustomobject]@{ Kind = 'filter'; Name = $_.name; File = $_.path } })
Show 'Modules and filters in IIS that are not from Microsoft' ($parts | Sort-Object Kind, Name, File -Unique |
    Select-Object Kind, Name, File, @{ n = 'Maker'; e = { Get-Maker $_.File } } | Where-Object { $_.Maker -ne 'Microsoft Corporation' })
$broken

# A line in a settings file can load code as well: a module, a handler or a program. In the folder of a site that takes no administrator
$server  = @(Get-Item "$env:windir\System32\inetsrv\config\applicationHost.config", "$env:windir\Microsoft.NET\Framework*\v*\CONFIG\web.config" | ForEach-Object { $_.FullName })
$folders = @(Get-WebConfiguration '/system.applicationHost/sites/site/application/virtualDirectory' -PSPath 'MACHINE/WEBROOT/APPHOST' | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_.physicalPath) } | Sort-Object -Unique)
$left    = @($folders | Where-Object { Get-Away $_ })
$closed  = @(); $links = @()
$files   = @(foreach ($d in $folders | Where-Object { $_ -notin $left }) {
    Get-ChildItem -LiteralPath $d -Recurse -Force -Filter web.config -ErrorAction SilentlyContinue -ErrorVariable no | ForEach-Object { $_.FullName }
    $closed += @($no | ForEach-Object { if ("$($_.TargetObject)" -match '\\') { "$($_.TargetObject)" } else { $d } })      # for a disk that is gone, Windows only gives its letter
    $links  += @(Get-ChildItem -LiteralPath $d -Recurse -Force -Attributes ReparsePoint -ErrorAction SilentlyContinue | Where-Object { $_.LinkType -in 'SymbolicLink', 'Junction' -and ($_.PSIsContainer -or $_.Name -eq 'web.config') })
})
$known   = @{}      # what Windows brings itself, so that a site that repeats it doesn't show
$lines   = @(foreach ($f in @($server) + @($files | Where-Object { $_ -notin $links.FullName } | Sort-Object -Unique)) {
    try { $xml = [xml] (Get-Content -LiteralPath $f -Raw) } catch { [pscustomobject]@{ Kind = 'NOT READ'; Name = ''; Loads = ''; File = $f }; continue }
    foreach ($n in $xml.SelectNodes("//*[local-name()='modules' or local-name()='httpModules' or local-name()='handlers' or local-name()='httpHandlers']/*[local-name()='add'] | //*[local-name()='aspNetCore' or local-name()='httpPlatform']")) {
        $script = $n.GetAttribute('scriptProcessor')
        $loads  = "$($n.GetAttribute('type'))$script$($n.GetAttribute('processPath')) $($n.GetAttribute('arguments'))".Trim()
        $for    = $n.GetAttribute('path')
        if (-not $loads -or $known["$for|$loads"]) { continue }
        if ($f -in $server -and ($loads -match '^(System|Microsoft)\.' -or ($script -and (Get-Maker ($script -split '\|')[0]) -eq 'Microsoft Corporation'))) { $known["$for|$loads"] = $true; continue }
        [pscustomobject]@{ Kind = $(if ($n.LocalName -eq 'add') { $n.ParentNode.LocalName } else { $n.LocalName }); Name = "$($n.GetAttribute('name')) $for".Trim(); Loads = $loads; File = $f }
    }
})
Show 'Code that the settings files load on top of that. Ask the owner of the site about each line' $lines
if ($links) { Show 'Links in the folders of the sites. IIS follows them, but this list does not. Look there by hand' ($links | Sort-Object FullName -Unique | Select-Object FullName, @{ n = 'LeadsTo'; e = { $_.Target -replace '^UNC\\', '\\' } }) }
foreach ($c in $closed | Sort-Object -Unique) { "I can't open $c, so look there by hand" }
foreach ($g in $left | Group-Object { Get-Away $_ }) { "NOT OPENED, on another computer: $($g.Group -join ', '). Is '$($g.Name)' yours? Then put that name into `$FileServers and run this again" }

$since = (Get-Date).AddDays(-$Days)
Show "Pages that ASP.NET compiled in the last $Days days" (Get-ChildItem "$env:windir\Microsoft.NET\Framework*\v*\Temporary ASP.NET Files" -Recurse -Filter *.compiled -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -gt $since } | Sort-Object LastWriteTime -Descending | Select-Object -First 40 LastWriteTime, @{ n = 'Page'; e = { ([xml] (Get-Content $_.FullName)).preserve.virtualPath } })
}
