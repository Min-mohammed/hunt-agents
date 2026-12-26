# A look at one question, in its own short run: can anybody keep an administrator out of a place in WMI, and what do the lists say then?
param([Parameter(Mandatory)] [string] $Root)
. "$Root\lib.ps1"
$help = 'Win32_SecurityDescriptorHelper'; $rights = 'CCDCLCSWRPWPRCWD'
function Say-Rights($Place) { try { $b = (Invoke-CimMethod -Namespace $Place -ClassName __SystemSecurity -MethodName GetSD -ErrorAction Stop).SD; "$((Invoke-CimMethod -ClassName $help -MethodName BinarySDToSDDL -Arguments @{ BinarySD = $b }).SDDL)" } catch { "can't be read: $($_.CategoryInfo.Category) | $($_.Exception.Message)" } }
$ways = [ordered]@{ shut1 = "O:SYG:SYD:P(A;CI;$rights;;;SY)"; shut2 = "O:SYG:SYD:P(D;CI;$rights;;;BA)(A;CI;$rights;;;SY)"; shut4 = "O:BAG:BAD:P(D;CI;$rights;;;WD)" }
$probe = @'
"$(whoami), high: $([bool] ((whoami /groups) -match 'S-1-16-(12288|16384)'))"
foreach ($s in 'shut1', 'shut2', 'shut4', 'subscription') {
    $no = $null; $x = @(Get-CimInstance -Namespace "root/$s" -ClassName __EventConsumer -ErrorAction SilentlyContinue -ErrorVariable no)
    if ($no) { foreach ($e in $no) { "  root/${s}: $($e.CategoryInfo.Category) | $($e.FullyQualifiedErrorId) | $($e.Exception.GetType().Name) | $($e.Exception.NativeErrorCode) | $($e.Exception.Message)" } } else { "  root/${s}: can be read, $($x.Count)" }
}
'@
function As-Task($User, $Password) {      # the same probe, as somebody else
    $f = "C:\work\as-$([guid]::NewGuid().ToString('n'))"; [IO.File]::WriteAllText("$f.ps1", "& { $probe } *>&1 | Out-String -Width 300 | Set-Content '$f.txt'"); icacls C:\work /grant "*S-1-5-32-545:(OI)(CI)M" | Out-Null
    $a = @{ TaskName = 'probe'; Action = (New-ScheduledTaskAction -Execute powershell.exe -Argument "-NoProfile -ExecutionPolicy Bypass -File $f.ps1"); User = $User; Force = $true }; if ($Password) { $a.Password = $Password } 
    Register-ScheduledTask @a -ErrorAction Stop | Out-Null; Start-ScheduledTask probe; foreach ($i in 1..60) { Start-Sleep 1; if (Test-Path "$f.txt") { break } }; Start-Sleep 1
    if (Test-Path "$f.txt") { Get-Content "$f.txt" | Where-Object { $_.Trim() } } else { "no answer: $((Get-ScheduledTaskInfo probe).LastTaskResult)" }
}
foreach ($w in $ways.GetEnumerator()) {
    New-CimInstance -Namespace root -ClassName __NAMESPACE -Property @{ Name = $w.Key } | Out-Null
    $sd = (Invoke-CimMethod -ClassName $help -MethodName SDDLToBinarySD -Arguments @{ SDDL = $w.Value }).BinarySD
    "$($w.Key): $((Invoke-CimMethod -Namespace "root/$($w.Key)" -ClassName __SystemSecurity -MethodName SetSD -Arguments @{ SD = [byte[]] $sd }).ReturnValue), $(Say-Rights "root/$($w.Key)")"
}
$pw = "Lab-$([guid]::NewGuid())"; New-LocalUser labuser -Password (ConvertTo-SecureString $pw -AsPlainText -Force) | Out-Null
Add-LocalGroupMember -SID S-1-5-32-545 -Member labuser -ErrorAction SilentlyContinue; Add-LocalGroupMember -SID S-1-5-32-559 -Member labuser      # the second one lets a task sign in
"`n==== at once"; Fresh $probe; As-Task SYSTEM; As-Task labuser $pw
"`n==== after a restart of WMI"; Restart-Service winmgmt -Force -WarningAction SilentlyContinue; Start-Sleep 5; "the service is $((Get-Service winmgmt).Status)"
foreach ($w in $ways.Keys) { "${w}: $(Say-Rights "root/$w")" }
Fresh $probe; As-Task SYSTEM; As-Task labuser $pw
"`n==== the list of scenario 20"
$o = Fresh ((Block '30-s20' 'Get-ScheduledTask \|') -replace "'2026-12-01'", "'$((Get-Date).AddHours(-2).ToString('s'))'"); Tail $o; Check ($o -notmatch 'THREW|CUT') 'runs to the end' $o
$d = (Get-ChildItem C:\work -Directory -Filter "$env:COMPUTERNAME-*" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; Import-Csv "$d\wmi.csv" | ForEach-Object { "$($_.Place) | $($_.Kind) | $($_.Name) | $($_.Runs)" }
"`n==== the lines of dc-list-agents.ps1"
$lines = [IO.File]::ReadAllLines("$own\dc-list-agents.ps1"); $a = [array]::FindIndex($lines, [Predicate[string]] { param($l) $l -match '^\s*\$spaces\s*=' }); $b = [array]::FindIndex($lines, [Predicate[string]] { param($l) $l -match "'locked' '' 'not known" }); "lines $a to $b"
$part = "function New-Row(`$Kind, `$Name, `$State, `$RunsAs, `$Runs, `$File) { `"`$Kind | `$Name | `$State | `$RunsAs | `$Runs`" }`n" + ($lines[$a..($b + 1)] -join "`n") + "`n'end'"
Fresh $part; $probe = $part; "as an ordinary user:"; As-Task labuser $pw
exit 0
