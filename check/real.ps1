# The scripts that need no domain, really run, with Defender on. Made sites, made keys: nothing here belongs to anybody
param([Parameter(Mandatory)] [string] $Folder)
$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'; $from = Get-Date; $script:pass = 0; $script:fail = 0
$own = (Get-Item $Folder).FullName; [void] [IO.Directory]::CreateDirectory('C:\work'); Set-Location C:\work
function Check($Ok, $Name, $Got) { if ($Ok) { $script:pass++; "PASS  $Name" } else { $script:fail++; "FAIL  $Name  -- got: $(("$Got".Trim() -replace '\s+', ' '))" } }
function Fill($File, $Set) { (@([IO.File]::ReadAllLines("$own\$File") | ForEach-Object { $l = $_; foreach ($k in $Set.Keys) { if ($l -match "^\`$$k\s*=") { $l = "`$$k = $($Set[$k])" } }; $l }) -join "`r`n") }
# as a person does it: a file, in a new window
function Fresh([string] $Text, [int] $Limit = 240) {
    $f = "C:\work\$([guid]::NewGuid().ToString('n'))"; [IO.File]::WriteAllText("$f.ps1", $Text)
    [IO.File]::WriteAllText("$f-w.ps1", "Set-Location C:\work; try { & '$f.ps1' *>&1 | Out-String -Stream -Width 220 | Set-Content '$f.out' -Encoding UTF8 } catch { `"THREW: `$_`" | Add-Content '$f.out' -Encoding UTF8 }")
    $p = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$f-w.ps1" -NoNewWindow -PassThru
    $late = -not $p.WaitForExit($Limit * 1000); if ($late) { taskkill.exe /t /f /pid $p.Id 2>&1 | Out-Null }
    $said = if (Test-Path "$f.out") { (Get-Content "$f.out" -Encoding UTF8 | Where-Object { "$_".Trim() }) -join "`n" }; if ($late) { "$said`nCUT after $Limit seconds" } else { "$said" }
}
function Tail($Text, $Lines = 12) { ($Text -split "`n" | Select-Object -Last $Lines) -join "`n" }

"installed: $((Install-WindowsFeature Web-Server, Web-Asp-Net45, Web-Scripting-Tools, Web-Http-Logging).ExitCode)"; Start-Service W3SVC
$appcmd = "$env:windir\System32\inetsrv\appcmd.exe"; $aspx = '<%@ Page Language="C#" %><script runat="server">void Page_Load(object s, EventArgs e) { Response.Write("this page runs"); }</script>'
$key = '<?xml version="1.0"?><configuration><appSettings><add key="keep" value="me" /></appSettings><system.web><machineKey validationKey="' + 'A' * 128 + '" decryptionKey="' + 'B' * 64 + '" validation="SHA1" decryption="AES" /></system.web></configuration>'
foreach ($x in @('intranet', 8081), @('shop', 8082)) { $name, $port = $x; $d = "C:\sites\$name"; [void] [IO.Directory]::CreateDirectory($d); [IO.File]::WriteAllText("$d\who.aspx", $aspx); [IO.File]::WriteAllText("$d\web.config", $key)
    $(& $appcmd add apppool "/name:$name" 2>&1; & $appcmd add site "/name:$name" "/bindings:http/*:${port}:" "/physicalPath:$d" 2>&1; & $appcmd set app "$name/" "/applicationPool:$name" 2>&1) | Where-Object { "$_" -match 'ERROR' } }
function Codes { (8081, 8082 | ForEach-Object { "$_=$(& curl.exe -s --connect-timeout 2 -m 60 -o NUL -w '%{http_code}' "http://127.0.0.1:$_/who.aspx")" }) -join ' ' }
function Conf { (Get-FileHash C:\sites\shop\web.config).Hash }
$c0 = Codes; $k0 = Conf; Check ($c0 -eq '8081=200 8082=200') 'both sites answer' $c0

"`n==== iis-check-updates"; $o = Fresh (Fill 'iis-check-updates.ps1' @{}); $o; Check ($o -and $o -notmatch 'THREW|CUT') 'runs to the end' $o
"`n==== iis-look"; $o = Fresh (Fill 'iis-look.ps1' @{}); Tail $o; Check ($o -match 'intranet' -and $o -notmatch 'THREW|CUT') 'runs to the end' $o
"`n==== iis-save-evidence"; $o = Fresh (Fill 'iis-save-evidence.ps1' @{ Run = '$true' }) 420; Tail $o; Check ($o -match 'Saved in C:\\IR\\' -and $o -notmatch 'THREW|CUT') 'saves everything' $o
"`n==== iis-stop-sites"; $o = Fresh (Fill 'iis-stop-sites.ps1' @{ Action = "'stop'" }); Tail $o; $c = Codes; Check ($c -eq '8081=000 8082=000') 'both sites are off' $c; $o = Fresh (Fill 'iis-stop-sites.ps1' @{ Action = "'undo'" }); Tail $o; $c = Codes; Check ($c -eq $c0) 'and on again' $c
"`n==== iis-machine-keys"; $o = Fresh (Fill 'iis-machine-keys.ps1' @{ Action = "'replace'"; Site = "'shop'" }); Tail $o; Check ((Conf) -ne $k0 -and $o -match 'signing key set') 'the keys are new' $o; $o = Fresh (Fill 'iis-machine-keys.ps1' @{ Action = "'undo'"; Site = "'shop'" }); Tail $o; Check ((Conf) -eq $k0) 'and as before after the undo' $o; $c = Codes; Check ($c -eq $c0) 'both sites answer' $c
foreach ($mode in 'web', 'remote-control') {
    "`n==== machine-close, $mode"; $o = Fresh (Fill 'machine-close.ps1' @{ Mode = "'$mode'"; Run = '$true' }); Tail $o 16
    $n = @(Get-NetFirewallRule -Group "IR close $mode" -ErrorAction SilentlyContinue).Count; $rpc = @((netsh rpc filter show filter) -match 'filterKey').Count; $t = [bool] (Get-ScheduledTask -TaskName "IR close $mode undo" -ErrorAction SilentlyContinue)
    Check ($o -match "Done\. $n rules are on" -and $n -ge 4 -and $t -and $o -notmatch 'THREW|CUT|WARNING') "closes: $n rules, $rpc interface filters, a task that opens it again: $t" $o
    if ($mode -eq 'remote-control') { Check ($rpc -ge 16) 'the interface filters are there' $rpc }
    # the way back, once by the task itself and once by the file
    if ($mode -eq 'web') { Start-ScheduledTask -TaskName "IR close $mode undo"; foreach ($i in 1..60) { Start-Sleep 1; if (-not (Get-NetFirewallRule -Group "IR close $mode" -ErrorAction SilentlyContinue)) { break } }; Start-Sleep 3 } else { Fresh "& 'C:\Program Files\IR\undo-$mode.ps1'" }
    $n = @(Get-NetFirewallRule -Group "IR close $mode" -ErrorAction SilentlyContinue).Count; $rpc = @((netsh rpc filter show filter) -match 'filterKey').Count; $t = [bool] (Get-ScheduledTask -TaskName "IR close $mode undo" -ErrorAction SilentlyContinue); Check (-not $n -and -not $rpc -and -not $t) "opens: $n rules, $rpc filters, task $t"
}
"`n==== host-local-only, look"; $o = Fresh (Fill 'host-local-only.ps1' @{}); Tail $o; Check ($o -match 'from outside this host' -and $o -notmatch 'THREW|CUT') 'runs to the end' $o
foreach ($p in , '30-s20-1') { "`n==== the block $p"; $o = Fresh ([IO.File]::ReadAllText("$own\..\page\$p.ps1")); Tail $o; Check ($o -notmatch 'THREW|CUT') 'runs to the end' $o }

"`n---- what Defender wrote down meanwhile"
$found = @(Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -ge $from }); $found | Format-List ThreatID, ProcessName, Resources | Out-String -Width 300
$events = @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Defender/Operational'; Id = 1121, 1122, 1116, 1117; StartTime = $from } -ErrorAction SilentlyContinue); $events | ForEach-Object { "$($_.Id) $(($_.Message -replace '\s+', ' ').Substring(0, [math]::Min(500, ($_.Message -replace '\s+', ' ').Length)))" }
Check (-not $found -and -not $events) "Defender blocked nothing: $($found.Count) detections, $($events.Count) rules that fired"
$s = Get-MpComputerStatus; Check ($s.RealTimeProtectionEnabled -and $s.BehaviorMonitorEnabled) 'and it was on until the end'
"`nTOTAL $script:pass passed, $script:fail failed, $([int] ((Get-Date) - $from).TotalSeconds) seconds"
if ($script:fail) { exit 1 }
