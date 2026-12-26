# What is about to change in four scripts and one block, on a real machine without a domain. The text comes from new.diff, and its sum shows that it is the one that goes on the site
param([Parameter(Mandatory)] [string] $Root)
$own = "$Root\next"; . "$Root\lib.ps1"
$sums = @(Get-Content "$Root\sums.txt" | ForEach-Object { $h, $f = $_ -split '\s+', 2; [pscustomobject]@{ Hash = $h.ToUpper(); File = Split-Path $f -Leaf } })
foreach ($s in $sums) { $h = (Get-FileHash "$own\$($s.File)").Hash; Check ($h -eq $s.Hash) "$($s.File) is the new text, $($h.Substring(0, 12))" $h }
"Defender's guard in real time is on: $((Get-MpComputerStatus).RealTimeProtectionEnabled)"

"`n#### the services that link servers to the cloud, and a list that Excel changed"
"installed: $((Install-WindowsFeature RSAT-AD-PowerShell).ExitCode)"; Enable-PSRemoting -SkipNetworkProfileCheck -Force -WarningAction SilentlyContinue 6>$null | Out-Null
$me = $env:COMPUTERNAME; "orders from the network: $(Invoke-Command -ComputerName $me -ScriptBlock { "answered by $env:COMPUTERNAME" })"
# a service that is started with 'slow' hangs as long as a file says so
Add-Type -OutputType ConsoleApplication -OutputAssembly C:\work\svc.exe -ReferencedAssemblies System.ServiceProcess -TypeDefinition 'class P : System.ServiceProcess.ServiceBase { static bool slow; static void Main(string[] a) { slow = a.Length > 0; Run(new P()); } void Hang(string f) { if (slow && System.IO.File.Exists("C:\\work\\" + f)) { RequestAdditionalTime(200000); System.Threading.Thread.Sleep(110000); } } protected override void OnStart(string[] a) { Hang("slow-start"); } protected override void OnStop() { Hang("slow-stop"); } }'
foreach ($n in 'ADSync', 'himds', 'WAPCSvc') { New-Service $n -BinaryPathName "C:\work\svc.exe$(if ($n -eq 'himds') { ' slow' })" -DisplayName "test $n" -StartupType Automatic | Out-Null }; Set-Service WAPCSvc -StartupType Manual; New-Service GCArcService -BinaryPathName C:\work\svc.exe -StartupType Disabled | Out-Null; Start-Service ADSync, himds
function State($Names = @('ADSync', 'himds', 'WAPCSvc', 'GCArcService')) { (Get-CimInstance Win32_Service | Where-Object { $_.Name -in $Names } | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.State),$($_.StartMode)" }) -join ' ' }
function Until($Name, $Want) { foreach ($i in 1..90) { if ((Get-Service $Name).Status -eq $Want) { break }; Start-Sleep 2 } }
$azure = 'RdAgent', 'WindowsAzureGuestAgent'; "the agents of this machine itself: $(($agents = State $azure))"
$list = 'C:\work\cloud-link-services-before.csv'; $first = State; $off = 'ADSync=Stopped,Disabled GCArcService=Stopped,Disabled himds=Stopped,Disabled WAPCSvc=Stopped,Disabled'; $less = $first.Replace('ADSync=Running,Auto', 'ADSync=Stopped,Disabled'); "before: $first"
function Links($Action, $Servers = "'$me', 'gone01'") { Fresh (Fill 'cloud-link-services.ps1' @{ Action = "'$Action'"; Servers = $Servers }) }
function Excel($How, $Skip) {      # what Excel saves: another separator, quotes only where they're needed, a row less and an empty one. Or each row in one cell
    if ($How -eq 'cell') { $l = @(Get-Content $list | ForEach-Object { '"' + ($_ -replace '^"([^"]*)"', '$1').Replace('"', '""') + '"' }) }
    else { $r = @(Import-Csv $list); $n = 'Computer', 'Server', 'Service', 'State', 'StartMode'; $l = @($n -join $How) + @($r | Where-Object { $_.Service -ne $Skip } | ForEach-Object { $x = $_; ($n | ForEach-Object { "$($x.$_)" }) -join $How }) + ($How * 4) }
    [IO.File]::WriteAllLines($list, [string[]] $l, (New-Object Text.UTF8Encoding $true)); $l | Select-Object -First 2
}
$o = Links look; $o; Check ($o -match 'Entra Connect Sync' -and $o -match '2 servers asked' -and $o -match 'gone01' -and (State) -eq $first) 'the look finds them, names the server that is gone, and changes nothing' $o
$o = Links stop; Tail $o 5; Check ((State) -eq $off) 'all are off' (State); $o = Links start '@()'; Check ((State) -eq $first -and $o -match '1 servers asked') 'the untouched list brings each one back, and names the server itself' $o
foreach ($how in ';', ',') {
    $null = Links stop; Excel $how ADSync; $o = Links start '@()'; Check ((State) -eq $less -and $o -notmatch 'THREW|FAILED') "saved with ${how}: the old sync service stays off, and the others are back" "$(State) $o"
    Set-Service ADSync -StartupType Automatic; Start-Service ADSync; $null = Links stop; $r = (Import-Csv $list | Where-Object { $_.Service -notin $azure } | Sort-Object Service | ForEach-Object { "$($_.Service)=$($_.State),$($_.StartMode)" }) -join ' '; Check ($r -eq $first) 'a second stop adds the one that was missing to the list' $r; $null = Links start '@()'; Check ((State) -eq $first) 'and all come back' (State)
}
$null = Links stop; Excel cell; $h = (Get-FileHash $list).Hash; $o = Links start '@()'; $o; Check ($o -match "THREW: I can't read .*Nothing was changed" -and (State) -eq $off) 'each row in one cell: it says that it cannot read the list, and changes nothing' $o
$o = Links stop; Check ($o -match "THREW: I can't read" -and (Get-FileHash $list).Hash -eq $h) 'a second stop does not write over it' $o
Remove-Item $list; $o = Links start '@()'; $o; Check ($o -match "THREW: There is no .*so I don't know what ran before") 'without a list it says so' $o
Set-Service ADSync -StartupType Automatic; Set-Service himds -StartupType Automatic; Set-Service WAPCSvc -StartupType Manual; Start-Service ADSync, himds; foreach ($n in $azure) { if ($agents -match $n) { Set-Service $n -StartupType Automatic; Start-Service $n } }; Check ((State) -eq $first -and (State $azure) -eq $agents) 'as at the start' "$(State) $(State $azure)"

"`n#### a service that hangs"
Set-Content C:\work\slow-stop 1; $t = Get-Date; $o = Links stop; $sec = [int] ((Get-Date) - $t).TotalSeconds; Tail $o 7
Check ((State) -eq $off.Replace('himds=Stopped', 'himds=Stop Pending')) "it hangs while it stops: the others are off, after $sec seconds" (State); Check ($o -match "FAILED on $me, himds: After a minute it still isn't stopped") 'and it is named' $o
Until himds Stopped; Remove-Item C:\work\slow-stop; Check ((State) -eq $off) 'later it is off as well' (State)
Set-Content C:\work\slow-start 1; $t = Get-Date; $o = Links start '@()'; $sec = [int] ((Get-Date) - $t).TotalSeconds; Tail $o 3
Check ((State) -eq $first.Replace('himds=Running', 'himds=Start Pending')) "it hangs while it starts: the others are back, after $sec seconds" (State); Check ($o -match "FAILED on $me, himds: After a minute it still isn't running") 'and it is named' $o
Until himds Running; Remove-Item C:\work\slow-start; Check ((State) -eq $first) 'later it runs as well' (State)
$n = State $azure; Check ($n -eq $agents) 'and the agents of the machine itself run as they did' $n
foreach ($n in 'ADSync', 'himds', 'WAPCSvc', 'GCArcService') { Stop-Service $n -ErrorAction SilentlyContinue; sc.exe delete $n | Out-Null }

"`n#### the block for a server that hands out software"
$block = [IO.File]::ReadAllText("$Root\text\page\42k-tier0-6.ps1"); $three = 'SMS_EXECUTIVE', 'SMS_SITE_COMPONENT_MANAGER', 'WsusService'; Check ($block -match 'SMS_EXECUTIVE' -and $block -match '\.Stop\(\)') 'it is the new text'
$o = Fresh $block; Check (-not $o) 'without these services it says nothing' $o
foreach ($n in $three) { New-Service $n -BinaryPathName "C:\work\svc.exe$(if ($n -eq 'SMS_EXECUTIVE') { ' slow' })" -StartupType Automatic | Out-Null; Start-Service $n }; "before: $(State $three)"
Set-Content C:\work\slow-stop 1; $t = Get-Date; $o = Fresh $block; $sec = [int] ((Get-Date) - $t).TotalSeconds; $o
Check ((State $three) -eq 'SMS_EXECUTIVE=Stop Pending,Disabled SMS_SITE_COMPONENT_MANAGER=Stopped,Disabled WsusService=Stopped,Disabled' -and $sec -lt 30 -and $o -notmatch 'THREW|Exception|annot') "all three are told, and it is through after $sec seconds" "$(State $three) $o"
$o = Fresh $block; Check ($o -match 'StopPending' -and $o -notmatch 'THREW|Exception|annot') 'once more, while one is still stopping' $o
Until SMS_EXECUTIVE Stopped; Remove-Item C:\work\slow-stop; $o = Fresh $block; $o; Check (@($o -split "`n" | Where-Object { $_ -match ' Stopped +Disabled' }).Count -eq 3 -and $o -notmatch 'THREW|Exception|annot') 'and later all three have stopped' $o
$three | ForEach-Object { sc.exe delete $_ | Out-Null }

"`n#### a program that borrows the name of LSASS, started by a web page"
Sites; Copy-Item C:\Windows\System32\PING.EXE C:\work\lsass.exe; $c = Codes; Check ($c -eq '8081=200 8082=200') 'both sites answer' $c
$null = & curl.exe -s -m 30 'http://127.0.0.1:8081/who.aspx?go=1'; Start-Sleep 2
$all = @(Get-CimInstance Win32_Process); $fake = @($all | Where-Object { $_.Name -eq 'lsass.exe' -and $_.CommandLine -match '-n 90[01]' }); $fake | ForEach-Object { "  $($_.ProcessId) from $($_.ParentProcessId) ($(($all | Where-Object ProcessId -eq $_.ParentProcessId).Name)): $($_.CommandLine)" }
Check ($fake.Count -eq 2 -and @($fake | Where-Object { $_.ParentProcessId -notin $all.ProcessId }).Count -eq 1) 'two of them run, and the one that started the first has ended'
foreach ($t in @{ Name = 'the one on the site'; At = "$Root\scripts" }, @{ Name = 'the new one'; At = "$Root\next" }) {
    $own = $t.At; $o = Fresh (Fill 'iis-look.ps1' @{}); Check ($o -notmatch 'THREW|CUT' -and $o -match 'lsass\.exe .*-n 900' -and $o -match '-n 901') "iis-look, $($t.Name): finds both" $o
    $o = Fresh (Fill 'iis-save-evidence.ps1' @{ Run = '$true' }) 420; $d = (Get-ChildItem C:\IR -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; $r = @(Import-Csv "$d\processes.csv")
    $a = @($r | Where-Object { $_.CommandLine -match '-n 90[01]' } | ForEach-Object { $_.Account }) -join ', '; $none = @($r | Where-Object { -not $_.Account }).Count; Check ($o -match 'Saved in' -and $a -eq 'IIS APPPOOL\intranet, IIS APPPOOL\intranet') "iis-save-evidence, $($t.Name): both have their account. $none of $($r.Count) programs have none" "$a $o"; ($r | Where-Object { -not $_.Account } | ForEach-Object { $_.Name }) -join ', '
}
$own = "$Root\next"; $o = Fresh (Fill 'iis-stop-sites.ps1' @{ Action = "'stop'" }); Tail $o 5; $c = Codes; Check ($c -eq '8081=000 8082=000') 'iis-stop-sites: both sites are off' $c; Check ($o -match 'STILL RUNNING' -and $o -match 'lsass  .*-n 900' -and $o -match 'lsass  .*-n 901') 'and it names both programs that go on' $o
$o = Fresh (Fill 'iis-stop-sites.ps1' @{ Action = "'undo'" }); $c = Codes; Check ($c -eq '8081=200 8082=200') 'and on again' $c
$fake | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep 1; Remove-Item C:\work\lsass.exe
foreach ($n in 1..3) { $t = Measure-Command { $x = @(Get-Process -IncludeUserName).Count }; $u = Measure-Command { $all = @(Get-CimInstance Win32_Process); $not = ($all | Where-Object { $_.Name -eq 'lsass.exe' } | Sort-Object CreationDate | Select-Object -First 1).ProcessId; $y = @(Get-Process -IncludeUserName -Id @(Get-Process | Where-Object { $_.Id -ne $not } | ForEach-Object { $_.Id }) -ErrorAction SilentlyContinue).Count }; "all: $x in $([int] $t.TotalMilliseconds) ms, without LSASS: $y in $([int] $u.TotalMilliseconds) ms" }
"`nTOTAL $script:pass passed, $script:fail failed, $([int] ((Get-Date) - $from).TotalSeconds) seconds"
if ($script:fail) { exit 1 }
