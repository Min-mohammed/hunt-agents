# The scripts that need no domain, really run, with Defender on. Made sites, made keys: nothing here belongs to anybody
param([Parameter(Mandatory)] [string] $Root)
. "$Root\lib.ps1"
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
"`n==== the list of scenario 20, with names that English doesn't have"
$u = [char] 0xFC; $n = "$([char] 0x66F4)$([char] 0x65B0)"      # an umlaut and a Japanese word
Register-ScheduledTask -TaskName "Pr${u}fung $n" -User SYSTEM -Trigger (New-ScheduledTaskTrigger -Daily -At 4am) -Action (New-ScheduledTaskAction -Execute cmd.exe -Argument "/c echo $n") | Out-Null
New-Service labwatch -DisplayName "${u}berwachung $n" -BinaryPathName 'C:\Windows\System32\cmd.exe /c exit' | Out-Null
New-LocalUser "j${u}rg" -Password (ConvertTo-SecureString "Lab-$(New-Guid)" -AsPlainText -Force) | Out-Null; Add-LocalGroupMember -SID S-1-5-32-544 -Member "j${u}rg"
$o = Fresh ((Block '30-s20' 'Get-ScheduledTask \|') -replace "'2026-12-01'", "'$((Get-Date).AddHours(-2).ToString('s'))'"); Tail $o; Check ($o -notmatch 'THREW|CUT') 'runs to the end' $o
$d = (Get-ChildItem C:\work -Directory -Filter "$env:COMPUTERNAME-*" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
$t = Import-Csv "$d\tasks.csv"; $s = Import-Csv "$d\services.csv"; $l = Import-Csv "$d\local-admins.csv"; $all = (Get-ChildItem $d | Sort-Object Name).Name -join ' '
Check ("\Pr${u}fung $n" -in $t.Task -and ($t.Action -like "*echo $n*") -and "${u}berwachung $n" -in $s.DisplayName -and ($l.Name -like "*\j${u}rg")) 'each name is there, letter by letter' (@($t.Task | Select-Object -First 5) -join ', ')
Check ($all -eq 'hidden-tasks.txt local-admins.csv new-services.csv services.csv startup.csv tasks.csv wmi.csv') 'all seven lists are there' $all
"hidden-tasks.txt: $((Get-Content "$d\hidden-tasks.txt" -ErrorAction SilentlyContinue) -join ', ')"; Check (Get-Content "$d\hidden-tasks.txt" -ErrorAction SilentlyContinue) 'the one of hidden tasks says something, also when no task hides'
Unregister-ScheduledTask -TaskName "Pr${u}fung $n" -Confirm:$false; sc.exe delete labwatch | Out-Null; Remove-LocalUser "j${u}rg"

"`n==== scenario 18: what was written to the web folders, and what the change journal says"
$page = "C:\inetpub\wwwroot\Pr${u}fung $n.aspx"; Set-Content -LiteralPath $page 'lab'
[void] [IO.Directory]::CreateDirectory('C:\work\elsewhere'); New-Item -ItemType Junction -Path C:\inetpub\wwwroot\pics -Target C:\work\elsewhere | Out-Null
$o = Fresh ((Block '28-s18' 'web-scripts\.csv') -replace "'2026-12-01'", "'$((Get-Date).AddHours(-2).ToString('s'))'"); Tail $o; Check ($page -in (Import-Csv C:\work\web-scripts.csv).FullName -and $o -notmatch 'THREW|CUT') 'the new page is on the list, letter by letter' $o
Check ($o -match 'C:\\inetpub\\wwwroot\\pics +C:\\work\\elsewhere') 'and a link in the web folder is named, with the place it leads to' $o; cmd /c rmdir C:\inetpub\wwwroot\pics
Remove-Item -LiteralPath $page; $b = Block '28-s18' 'usn-pages\.csv'
$o = Fresh $b; Tail $o 4; Check ($o -match '\.aspx' -and $o -notmatch 'THREW|CUT|Cannot find path') 'the journal still names pages that are gone' $o
$o = Fresh ($b -replace "-Pattern '[^']*'", "-Pattern 'no-such-page-anywhere'"); Tail $o 4; Check ($o -match '(?m)^0 lines name a page' -and $o -notmatch 'THREW|CUT|Cannot find path') 'with nothing to find it says so' $o

"`n==== a virtual machine that is cut off"
if ((Get-Service vmms -ErrorAction SilentlyContinue).Status -ne 'Running') { "no Hyper-V on this machine, so this was left out" } else {
    if (-not (Get-Command New-VM -ErrorAction SilentlyContinue)) { "tools: $((Install-WindowsFeature Hyper-V-PowerShell).ExitCode)" }
    $lan = "B${u}ro $n"; New-VMSwitch -Name $lan -SwitchType Private | Out-Null; New-VM -Name 'SYNC 01' -MemoryStartupBytes 64MB -NoVHD -SwitchName $lan | Out-Null; Add-VMNetworkAdapter -VMName 'SYNC 01' -SwitchName $lan -Name "R${u}ckweg"
    $b = (Block '42k-tier0' 'Get-VMNetworkAdapter') -replace '<vm>', 'SYNC 01'; $o = Fresh $b; Tail $o; $a = @(Get-VMNetworkAdapter -VMName 'SYNC 01'); $list = @(Import-Csv 'C:\work\SYNC 01-network.csv')
    Check ($a.Count -eq 2 -and -not ($a | Where-Object Connected) -and $o -notmatch 'THREW|CUT') 'both cables are out' $o
    Check ($list.Count -eq 2 -and -not ($list | Where-Object SwitchName -ne $lan) -and "R${u}ckweg" -in $list.Name) 'the list has the right names for the way back' (($list | ForEach-Object { "$($_.Name)=$($_.SwitchName)" }) -join ', ')
    $undo = ($b -split "`r?`n" | Where-Object { $_ -match '^# Undo: ' }) -replace '^# Undo: ', '' -replace '<switch>', $list[0].SwitchName; Invoke-Expression $undo
    Check (@(Get-VMNetworkAdapter -VMName 'SYNC 01' | Where-Object { $_.Connected -and $_.SwitchName -eq $lan }).Count -eq 2) 'with the name from the list both go back in'; Remove-VM 'SYNC 01' -Force; Remove-VMSwitch $lan -Force
}

"`n---- what Defender wrote down meanwhile"
$found = Events $from; $found
Check (-not $found) "Defender blocked nothing: $($found.Count) lines"
$s = Get-MpComputerStatus; Check ($s.RealTimeProtectionEnabled -and $s.BehaviorMonitorEnabled) 'and it was on until the end'
"`nTOTAL $script:pass passed, $script:fail failed, $([int] ((Get-Date) - $from).TotalSeconds) seconds"
if ($script:fail) { exit 1 }
