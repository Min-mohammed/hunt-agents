# The scripts that need no domain, really run, with Defender on. Made sites, made keys: nothing here belongs to anybody
param([Parameter(Mandatory)] [string] $Root, [string] $Scripts = 'next')
$own = "$Root\$Scripts"; . "$Root\lib.ps1"
Sites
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
foreach ($p in , '30-s20-1') { "`n==== the block $p"; $o = Fresh ([IO.File]::ReadAllText("$Root\text\page\$p.ps1")); Tail $o; Check ($o -notmatch 'THREW|CUT') 'runs to the end' $o }

"`n---- what Defender wrote down meanwhile"
$found = Events $from; $found
Check (-not $found) "Defender blocked nothing: $($found.Count) lines"
$s = Get-MpComputerStatus; Check ($s.RealTimeProtectionEnabled -and $s.BehaviorMonitorEnabled) 'and it was on until the end'
"`nTOTAL $script:pass passed, $script:fail failed, $([int] ((Get-Date) - $from).TotalSeconds) seconds"
if ($script:fail) { exit 1 }
