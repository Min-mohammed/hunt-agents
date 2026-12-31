& {
# First check for traces of ARTEX. This only reads. It changes nothing, and there is nothing to fill in
$Days = 30      # how far to look back, in the logs and for what is new

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. That is the one that comes with Windows.' }
$own   = 'First check for traces of ARTEX'
$name  = '(?i)(^|[^a-z])(arte?x|antifox|scopeweaver)'
$words = '(?i)(^|[^a-z])(arte?x|antifox|scopeweaver)|OK' + 'QUOTED|OK' + 'ENC|=EC2=|=WEB' + 'CONFIG='      # and texts that it printed on hacked servers
$since = (Get-Date).AddDays(-$Days)
$found = @{ Names = 0; Knocks = 0; Missed = @() }
$admin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$dc    = (Get-CimInstance Win32_ComputerSystem).DomainRole -ge 4
function Get-Short($Text, $Most = 170) { $t = "$Text" -replace '\s+', ' '; if ($t.Length -gt $Most) { $t.Substring(0, $Most) + '...' } else { $t } }
function Show-Hit($What, $Rows) {
    $r = @($Rows | Where-Object { $_ }); if (-not $r) { return }
    $found.Names += $r.Count; "  FOUND  $What"; $r | Select-Object -First 20 | ForEach-Object { '         ' + (Get-Short $_) }; if ($r.Count -gt 20) { "         and $($r.Count - 20) more" }
}
function Show-List($Rows) { $r = @($Rows | Where-Object { $_ }); if (-not $r) { '  nothing' } else { $r | Select-Object -First 40 | ForEach-Object { '  ' + (Get-Short $_) }; if ($r.Count -gt 40) { "  and $($r.Count - 40) more" } } }
function Get-Try($What, [scriptblock] $Do) { try { & $Do } catch { if ("$($_.FullyQualifiedErrorId)" -notlike 'NoMatchingEventsFound*') { $found.Missed += "${What}: $(Get-Short $_.Exception.Message 110)" } } }
function Get-Log($Log, $Ids) { Get-WinEvent -FilterHashtable @{ LogName = $Log; Id = $Ids; StartTime = $since } -MaxEvents 20000 | ForEach-Object { [pscustomobject] @{ At = $_.TimeCreated; Id = $_.Id; Text = @($_.Properties | ForEach-Object { "$($_.Value)" }) } } }
function Get-Who($Sid) { try { (New-Object Security.Principal.SecurityIdentifier $Sid).Translate([Security.Principal.NTAccount]).Value } catch { $Sid } }
function Get-Stamp($d) { $d.ToString('yyyy-MM-dd HH:mm') }

"Looking on $env:COMPUTERNAME, $Days days back, as $env:USERNAME. $((Get-Date).ToUniversalTime().ToString('s'))Z"
if (-not $admin) { 'You are not an administrator in this window, so this sees less. Better: open Windows PowerShell with Run as administrator, and paste it again.' }

"`n1. ARTEX BY NAME, ON THIS COMPUTER"
Show-Hit 'running programs' (Get-Try 'the running programs' { Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and "$($_.Name) $($_.ExecutablePath) $($_.CommandLine)" -match $words } | ForEach-Object { "$($_.ProcessId)  $($_.Name)  $($_.CommandLine)" } })
Show-Hit 'services' (Get-Try 'the services' { Get-CimInstance Win32_Service | Where-Object { "$($_.Name) $($_.DisplayName) $($_.PathName)" -match $name } | ForEach-Object { "$($_.Name)  $($_.State)  $($_.PathName)" } })
Show-Hit 'scheduled tasks' (Get-Try 'the scheduled tasks' { Get-ScheduledTask | Where-Object { "$($_.TaskPath)$($_.TaskName) $(@($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }))" -match $name } | ForEach-Object { "$($_.TaskPath)$($_.TaskName)  $(@($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }))" } })
if (-not $dc) { Show-Hit 'accounts on this computer' (Get-Try 'the accounts' { Get-CimInstance Win32_UserAccount -Filter 'LocalAccount=True' | Where-Object { $_.Name -match $name } | ForEach-Object { $_.Name } }) }
$places = @("$env:SystemRoot\Temp", $env:PUBLIC, $env:ProgramData, "$env:SystemDrive\inetpub\wwwroot", "$env:SystemDrive\Temp") + @(Get-ChildItem "$env:SystemDrive\Users" -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object { "$($_.FullName)\AppData\Local\Temp"; "$($_.FullName)\Downloads"; "$($_.FullName)\Desktop" })
$files = @(Get-ChildItem "$env:SystemDrive\" -Force -ErrorAction SilentlyContinue) + @(foreach ($p in $places | Select-Object -Unique) { if (Test-Path -LiteralPath $p -ErrorAction SilentlyContinue) { Get-ChildItem -LiteralPath $p -Recurse -Depth 3 -Force -ErrorAction SilentlyContinue } })
Show-Hit 'files and folders' ($files | Where-Object { $_.Name -match $name } | ForEach-Object { "$(Get-Stamp $_.CreationTime)  $($_.FullName)" })
Show-Hit 'files that start with zz and a number, which it has used. Your own can too' ($files | Where-Object { $_.Name -match '^zz\d' } | ForEach-Object { "$(Get-Stamp $_.CreationTime)  $($_.FullName)" })
$ps = @(Get-Try 'the PowerShell log' { Get-Log 'Windows PowerShell' 400, 600 }) + @(Get-Try 'the log of PowerShell scripts' { Get-Log 'Microsoft-Windows-PowerShell/Operational' 4104 })
Show-Hit 'commands in the PowerShell logs' ($ps | ForEach-Object { $t = $_.Text -join ' ' -replace '\s+EngineVersion=[\s\S]*'; if ($t -match $words -and $t -notmatch "$own|arte\?x\|") { $at = [regex]::Match($t, $words).Index; "$(Get-Stamp $_.At)  $($t.Substring([Math]::Max(0, $at - 60)))" } } | Select-Object -Unique)
Show-Hit 'jobs of SQL Server with a name such as zz201_136494' (Get-Try 'the application log' { Get-Log 'Application' 208 | ForEach-Object { $t = $_.Text -join ' '; if ($t -match '\bzz\d+_') { "$(Get-Stamp $_.At)  $t" } } })
if (-not $found.Names) { '  nothing' }

"`n2. DID IT KNOCK? Requests to IIS on this computer that gave its name"
$logs = @("$env:SystemDrive\inetpub\logs\LogFiles")
$logs += @(Get-Try 'where IIS keeps its logs' { $c = "$env:SystemRoot\System32\inetsrv\config\applicationHost.config"; if ($admin -and (Test-Path $c)) { ([xml] (Get-Content -LiteralPath $c -Raw)).SelectNodes('//logFile[@directory]') | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_.directory) } } })
$knocks = @(foreach ($f in $logs | Where-Object { $_ -notmatch '^[\\/]{2}' } | Select-Object -Unique | Where-Object { Test-Path -LiteralPath $_ -ErrorAction SilentlyContinue } | ForEach-Object { Get-ChildItem -LiteralPath $_ -Recurse -Filter *.log -File -ErrorAction SilentlyContinue } | Where-Object { $_.LastWriteTime -gt $since }) {
    Get-Try "the log $($f.FullName)" {
        $lines = @(Select-String -LiteralPath $f.FullName -Pattern 'arte?x|antifox|scopeweaver|norma/\d|spa-api-recon' | ForEach-Object { $_.Line })
        if ($lines) {
            $cols = @("$((Select-String -LiteralPath $f.FullName -Pattern '^#Fields:' | Select-Object -Last 1).Line)" -replace '^#Fields:\s*' -split ' '); $ua = [Array]::IndexOf($cols, 'cs(User-Agent)'); $ip = [Array]::IndexOf($cols, 'c-ip'); $st = [Array]::IndexOf($cols, 'sc-status')
            foreach ($l in $lines) { $v = $l -split ' '; if ($ua -ge 0 -and $v.Count -gt $ua -and $v[$ua] -match "$name|^norma/\d|spa-api-recon") { [pscustomobject] @{ From = $v[$ip]; Agent = $v[$ua]; Good = "$($v[$st])" -like '2*' } } }
        }
    }
})
$found.Knocks = $knocks.Count
if ($knocks) { $knocks | Group-Object From, Agent | Sort-Object Count -Descending | Select-Object -First 20 | ForEach-Object { "  FOUND  $($_.Count) from $($_.Group[0].From) as $(Get-Short $_.Group[0].Agent 60). The server answered $(@($_.Group | Where-Object { $_.Good }).Count) of them with a page" } } else { '  nothing, or IIS is not here' }

"`n3. NEW IN $Days DAYS, WHERE AN ATTACKER LEAVES A WAY BACK. Do you know each one?"
'Services'
Show-List (Get-Try 'new services' { Get-Log 'System' 7045 | ForEach-Object { "$(Get-Stamp $_.At)  $($_.Text[0])  $($_.Text[1])" } })
'Scheduled tasks'
Show-List (Get-Try 'new tasks' { Get-ChildItem "$env:SystemRoot\System32\Tasks" -Recurse -File -Force -ErrorAction $(if ($admin) { 'Stop' } else { 'SilentlyContinue' }) | Where-Object { $_.CreationTime -gt $since } | Sort-Object CreationTime -Descending | ForEach-Object { "$(Get-Stamp $_.CreationTime)  $($_.FullName.Substring("$env:SystemRoot\System32\Tasks".Length))" } })
if ($admin) {
    'Accounts that were made here, or made an administrator here'
    Show-List (Get-Try 'new accounts' { Get-Log 'Security' 4720, 4728, 4732, 4756 | ForEach-Object { if ($_.Id -eq 4720) { "$(Get-Stamp $_.At)  $($_.Text[0]) was made by $($_.Text[4])" } elseif ($_.Text[2] -match 'Admin' -or $_.Text[4] -match '-(512|519|544)$') { "$(Get-Stamp $_.At)  $(Get-Who $_.Text[1]) was added to $($_.Text[2]) by $($_.Text[6])" } } })
}
'Pages in the folder of the web server'
Show-List ($files | Where-Object { $_.FullName -like "$env:SystemDrive\inetpub\wwwroot\*" -and $_.Extension -match '^\.(aspx|ashx|asmx|asp|php|jsp|jspx)$' -and $_.LastWriteTime -gt $since } | ForEach-Object { "$(Get-Stamp $_.LastWriteTime)  $($_.FullName)" })

''
if ($found.Missed) { 'NOT READ, so this part of the answer is missing:'; $found.Missed | Select-Object -Unique | ForEach-Object { "  $_" }; '' }
if ($found.Names) { 'Something here carries a known name of ARTEX. Do not delete it yet. Take the computer off the network, and go on with the page Remove ARTEX.' }
elseif ($found.Knocks) { 'It knocked on the web server. That alone does not mean that it came in. Read list 3, and look at what those addresses asked for.' }
else { 'Nothing here carries a known name of ARTEX. That is no proof: names are easy to change, and most of what it does leaves nothing on a computer. Read list 3.' }
}
