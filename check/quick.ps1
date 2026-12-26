# A look at one question, in its own short run: how does Windows keep an administrator out of a place in WMI, and what do the lists say then?
param([Parameter(Mandatory)] [string] $Root)
. "$Root\lib.ps1"
$help = 'Win32_SecurityDescriptorHelper'; $rights = 'CCDCLCSWRPWPRCWD'
function Say-Rights($Place) { try { $b = (Invoke-CimMethod -Namespace $Place -ClassName __SystemSecurity -MethodName GetSD -ErrorAction Stop).SD; "$((Invoke-CimMethod -ClassName $help -MethodName BinarySDToSDDL -Arguments @{ BinarySD = $b }).SDDL)" } catch { "can't be read: $($_.CategoryInfo.Category) $($_.Exception.Message)" } }
"who: $(whoami) $((whoami /groups | Select-String 'S-1-16-').Line -replace '\s+', ' ')"; "root: $(Say-Rights root)"; "root/subscription: $(Say-Rights root/subscription)"
$ways = [ordered]@{
    shut1 = "O:SYG:SYD:P(A;CI;$rights;;;SY)"
    shut2 = "O:SYG:SYD:P(D;CI;$rights;;;BA)(A;CI;$rights;;;SY)"
    shut3 = "O:BAG:BAD:P(D;CI;CC;;;BA)(A;CI;$rights;;;SY)"
    shut4 = "O:BAG:BAD:P(D;CI;$rights;;;WD)"
    shut5 = "O:BAG:BAD:(D;CI;$rights;;;BA)(A;CI;$rights;;;SY)"
}
$probe = @'
foreach ($c in '__EventConsumer', '__NAMESPACE', '__Win32Provider') {
    $no = $null; $x = @(Get-CimInstance -Namespace <place> -ClassName $c -ErrorAction SilentlyContinue -ErrorVariable no)
    if ($no) { foreach ($e in $no) { "new window, ${c}: $($e.CategoryInfo.Category) | $($e.FullyQualifiedErrorId) | $($e.Exception.GetType().Name) | $($e.Exception.NativeErrorCode) | $($e.Exception.Message)" } } else { "new window, ${c}: can be read, $($x.Count)" }
}
try { $x = @(Get-WmiObject -Namespace <place> -Class __EventConsumer -ErrorAction Stop); 'the old command: can be read' } catch { "the old command: $($_.CategoryInfo.Category), $($_.Exception.Message)" }
'@
foreach ($w in $ways.GetEnumerator()) {
    "`n==== $($w.Key): $($w.Value)"
    New-CimInstance -Namespace root -ClassName __NAMESPACE -Property @{ Name = $w.Key } | Out-Null; "at first: $(Say-Rights "root/$($w.Key)")"
    $sd = (Invoke-CimMethod -ClassName $help -MethodName SDDLToBinarySD -Arguments @{ SDDL = $w.Value }).BinarySD
    "set: $((Invoke-CimMethod -Namespace "root/$($w.Key)" -ClassName __SystemSecurity -MethodName SetSD -Arguments @{ SD = [byte[]] $sd }).ReturnValue)"
    "then: $(Say-Rights "root/$($w.Key)")"
    Fresh ($probe -replace '<place>', "root/$($w.Key)")
}
"`n==== the list of scenario 20"
$o = Fresh ((Block '30-s20' 'Get-ScheduledTask \|') -replace "'2026-12-01'", "'$((Get-Date).AddHours(-2).ToString('s'))'"); Tail $o; Check ($o -notmatch 'THREW|CUT') 'runs to the end' $o
$d = (Get-ChildItem C:\work -Directory -Filter "$env:COMPUTERNAME-*" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; Import-Csv "$d\wmi.csv" | ForEach-Object { "$($_.Place) | $($_.Kind) | $($_.Name) | $($_.Runs)" }
"`n==== the lines of dc-list-agents.ps1"
$lines = [IO.File]::ReadAllLines("$own\dc-list-agents.ps1"); $a = [array]::FindIndex($lines, [Predicate[string]] { param($l) $l -match '^\s*\$spaces\s*=' }); $b = [array]::FindIndex($lines, [Predicate[string]] { param($l) $l -match "'locked' '' 'not known" }); "lines $a to $b"
Fresh ("function New-Row(`$Kind, `$Name, `$State, `$RunsAs, `$Runs, `$File) { `"`$Kind | `$Name | `$State | `$RunsAs | `$Runs`" }`n" + ($lines[$a..($b + 1)] -join "`n"))
exit 0
