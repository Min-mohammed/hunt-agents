& {
# Do the fixes of December 2026 for IIS and ASP.NET work on this server? Changes nothing.
# These are the lowest fixed versions. The next months bring higher ones, which are fine too
$windows = @{ '14393' = 9784, 'KB5143581'; '17763' = 9625, 'KB5143582'; '19044' = 7943, 'KB5143583'; '19045' = 7943, 'KB5143583'; '20348' = 6019, 'KB5143584'
    '26100' = 34034, 'KB5143580'; '26100 Client' = 10251, 'KB5143579'; '26200 Client' = 10251, 'KB5143579'; '26300 Client' = 10251, 'KB5143579'; '28000 Client' = 3782, 'KB5143578' }
function Get-Lowest([version] $Now, [string] $Build) {      # of System.Web.dll, for each version of .NET Framework
    if ($Now.Major -eq 2) { return [version] $(switch ($Build) { '14393' { '2.0.50727.8990' } '17763' { '2.0.50727.9077' } default { '2.0.50727.9192' } }) }
    if ($Now -ge '4.8.10000.0') { [version] '4.8.10011.0' } elseif ($Now -ge '4.8.9000.0') { [version] '4.8.9366.0' } elseif ($Now -ge '4.8.0.0') { [version] '4.8.4813.0' } else { [version] '4.7.4152.0' }
}

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
$os    = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$build = "$($os.CurrentBuildNumber)"
$need  = $windows[$(if ("$($os.InstallationType)" -eq 'Client' -and $build -ge '26100') { "$build Client" } else { $build })]
$open  = 0
"$($os.ProductName), build $build.$($os.UBR)"

$what = 'Windows update, for CVE-2026-105519 and CVE-2026-145705'
$hot  = if ($build -eq '26100') { Get-HotFix -Id KB5143588 -ErrorAction SilentlyContinue }      # Server 2025 can take this one without a restart
if (-not $need) { "${what}: NOT LISTED. Microsoft has no update for this version, or this script is older than your Windows"; $open++ }
elseif ($os.UBR -ge $need[0] -or $hot) { "${what}: fixed" }
else { "${what}: NOT FIXED. It needs build $build.$($need[0]) or later, which comes with $($need[1])"; $open++ }

foreach ($dll in Get-ChildItem "$env:windir\Microsoft.NET\Framework*\v*\System.Web.dll") {
    $f = $dll.VersionInfo
    $now = [version] ('{0}.{1}.{2}.{3}' -f $f.FileMajorPart, $f.FileMinorPart, $f.FileBuildPart, $f.FilePrivatePart)
    $low = Get-Lowest $now $build
    $what = ".NET Framework update, for CVE-2026-142748, in $($dll.Directory.Parent.Name)\$($dll.Directory.Name)"
    if ($now -ge $low) { "${what}: fixed" } else { "${what}: NOT FIXED. It is $now and needs $low or later"; $open++ }
}

$servicing = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion'
$waiting   = (Test-Path "$servicing\Component Based Servicing\RebootPending") -or (Test-Path "$servicing\WindowsUpdate\Auto Update\RebootRequired")
"Last restart: $((Get-CimInstance Win32_OperatingSystem).LastBootUpTime)"
if ($waiting)   { "`nRESTART NEEDED. An update is waiting for it, and the old code runs until then. Restart the whole server, then run this again" }
elseif ($open)  { "`nOPEN. Install the updates above, restart the whole server, then run this again" }
else            { "`nAll three are fixed on this server" }
}
