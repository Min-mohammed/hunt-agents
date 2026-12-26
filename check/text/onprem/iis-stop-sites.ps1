& {
$Action = 'look'                    # 'look', 'stop' or 'undo'
$Sites  = '*'                       # every site, or names: 'Default Web Site', 'intranet'
$File   = '.\sites-before.csv'      # what ran before. Undo reads it, so keep it

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. The IIS module needs it.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
if ($Action -notin 'look', 'stop', 'undo') { throw "There is no action called '$Action'." }
Import-Module WebAdministration
function Get-State($Kind, $Name) { try { $is = "$((Get-Item -LiteralPath "IIS:\$Kind\$Name").State)"; if ($is) { $is } else { 'not running' } } catch { 'unknown' } }      # IIS has no state for a site that it can't start, for example because its pool is gone
function Set-AutoStart($Kind, $Name, $On) { Set-ItemProperty -LiteralPath "IIS:\$Kind\$Name" -Name $(if ($Kind -eq 'Sites') { 'serverAutoStart' } else { 'autoStart' }) -Value $On }

if ($Action -eq 'undo') {
    if (-not (Test-Path $File)) { throw "There is no $File here, so I don't know what ran before." }
    foreach ($r in Import-Csv $File) {      # the pools come first, so that a site finds its pool running
        try {
            if (-not (Test-Path -LiteralPath "IIS:\$($r.Kind)\$($r.Name)")) { "$($r.Name) is gone, so I skipped it"; continue }
            Set-AutoStart $r.Kind $r.Name ($r.AutoStart -eq 'True')
            if ($r.State -eq 'Started' -and (Get-State $r.Kind $r.Name) -ne 'Started') { if ($r.Kind -eq 'Sites') { Start-Website $r.Name } else { Start-WebAppPool $r.Name } }
            '{0,-9} {1}: {2}' -f $r.Kind, $r.Name, (Get-State $r.Kind $r.Name)
        } catch { "FAILED, so start this by hand: $($r.Kind) $($r.Name): $($_.Exception.Message)" }
    }
    return
}

$every = @(Get-ChildItem IIS:\Sites | ForEach-Object {
    $how = @($_.bindings.Collection | ForEach-Object { $_.protocol })
    [pscustomobject]@{ Name = $_.Name; Web = [bool] ($how -match '^https?$'); Ftp = 'ftp' -in $how; AutoStart = $_.serverAutoStart; Pools = @(@($_.applicationPool) + @(Get-WebApplication -Site $_.Name | ForEach-Object { $_.applicationPool }) | Sort-Object -Unique) }
})
$mine = @($every | Where-Object { $n = $_.Name; @($Sites | Where-Object { $n -like $_ }).Count })
if (-not $mine) { throw "No site is called $($Sites -join ', '). There are: $(($every | ForEach-Object { $_.Name }) -join ', ')." }
$ftp    = @($mine | Where-Object Ftp | ForEach-Object { $_.Name })
$mine   = @($mine | Where-Object Web)
$used   = @($mine | ForEach-Object { $_.Pools } | Sort-Object -Unique | Where-Object { try { Test-Path -LiteralPath "IIS:\AppPools\$_" } catch { $true } })      # a site can name a pool that is long gone
$others = @($every | Where-Object { $_.Web -and $_.Name -notin @($mine | ForEach-Object { $_.Name }) } | ForEach-Object { $_.Pools })
$pools  = @($used | Where-Object { $_ -notin $others })
$now = @($pools | ForEach-Object { [pscustomobject]@{ Kind = 'AppPools'; Name = $_; State = Get-State AppPools $_; AutoStart = $(try { (Get-ItemProperty -LiteralPath "IIS:\AppPools\$_" -Name autoStart).Value } catch { $true }) } })
$now += @($mine | ForEach-Object { [pscustomobject]@{ Kind = 'Sites'; Name = $_.Name; State = Get-State Sites $_.Name; AutoStart = $_.AutoStart } })
($now | Format-Table -AutoSize | Out-String).Trim()
$used | Where-Object { $_ -in $others } | ForEach-Object { "The pool $_ also runs another site, so it stays on" }
if ($ftp) { "FTP isn't stopped here: $($ftp -join ', '). Stop-Service FTPSVC stops it on the whole server" }
if ($Action -eq 'look') { "`nPractice run. Nothing has changed. $($mine.Count) sites and $($pools.Count) pools would be stopped"; return }

# Write down what runs. A second run adds what is new, and leaves the first record as it is
$old  = @(if (Test-Path $File) { Import-Csv $File })
$have = @($old | ForEach-Object { "$($_.Kind)/$($_.Name)" })
@($old) + @($now | Where-Object { "$($_.Kind)/$($_.Name)" -notin $have }) | Sort-Object Kind, Name | Export-Csv $File -NoTypeInformation -Encoding UTF8

# Note which programs these sites started, because those don't stop with the site
$all     = @(Get-CimInstance Win32_Process)
$workers = @($all | Where-Object { $_.Name -eq 'w3wp.exe' -and $_.CommandLine -match '-ap "([^"]+)"' -and $Matches[1] -in $pools })
$started = @(); $look = $workers
while ($look) {
    $next = @(foreach ($p in $look) { $all | Where-Object { $_.ParentProcessId -eq $p.ProcessId -and $_.CreationDate -ge $p.CreationDate -and $_.ProcessId -notin $started } })
    $started += @($next | ForEach-Object { $_.ProcessId }); $look = $next
}

$failed = [ordered]@{}; $off = 'Stopped', 'not running'      # one that can't be stopped must not keep the others running
foreach ($s in $mine)  { try { Set-AutoStart Sites $s.Name $false; if ((Get-State Sites $s.Name) -notin $off) { Stop-Website $s.Name } } catch { $failed["site $($s.Name)"] = $_.Exception.Message } }
foreach ($p in $pools) { try { Set-AutoStart AppPools $p $false; if ((Get-State AppPools $p) -notin $off) { Stop-WebAppPool $p } } catch { $failed["pool $p"] = $_.Exception.Message } }
# A page that is busy keeps its worker process alive for a while. Give it ten seconds
$busy = { @($workers | ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue } | Where-Object { $_.Name -eq 'w3wp' }) }
for ($i = 0; $i -lt 20 -and (& $busy); $i++) { Start-Sleep -Milliseconds 500 }
& $busy | Stop-Process -Force -ErrorAction SilentlyContinue
for ($i = 0; $i -lt 20 -and @($pools | Where-Object { (Get-State AppPools $_) -eq 'Stopping' }).Count; $i++) { Start-Sleep -Milliseconds 500 }

"`nAfter:"
foreach ($n in @($mine | ForEach-Object { "Sites\$($_.Name)" }) + @($pools | ForEach-Object { "AppPools\$_" })) {
    $kind, $name = $n -split '\\', 2; $what = "$(if ($kind -eq 'Sites') { 'site' } else { 'pool' }) $name"; $is = Get-State $kind $name; "${what}: $is"
    if ($is -notin $off -and -not $failed[$what]) { $failed[$what] = "it is still '$is'" }
}
if ($failed.Count) { "`nFAILED, so stop these by hand:"; $failed.Keys | ForEach-Object { "${_}: $($failed[$_])" } }
function Get-Owned($All) {      # every program with its account, apart from LSASS. That one keeps the passwords, and to Defender opening it looks like a theft
    $not = ($All | Where-Object { $_.Name -eq 'lsass.exe' } | Sort-Object CreationDate | Select-Object -First 1).ProcessId      # the oldest is the real one. A program that borrows its name starts later
    Get-Process -IncludeUserName -Id @(Get-Process | Where-Object { $_.Id -ne $not } | ForEach-Object { $_.Id }) -ErrorAction SilentlyContinue
}
$names = @($pools | ForEach-Object { "IIS APPPOOL\$_" })
$left  = @(Get-Owned $all | Where-Object { $_.Name -ne 'w3wp' -and ($_.Id -in $started -or $_.UserName -in $names) })
if (-not $left) { 'Nothing that these sites started is still running'; return }
"`nSTILL RUNNING. The site started these programs, and they didn't stop with it:"
foreach ($l in $left) { '{0,7}  {1}  {2}' -f $l.Id, $l.Name, (Get-CimInstance Win32_Process -Filter "ProcessId=$($l.Id)").CommandLine }
}
