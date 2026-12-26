# A look at one question, in its own short run: somebody puts a program into a place in WMI and then shuts administrators out. Do the lists still find it?
param([Parameter(Mandatory)] [string] $Root)
. "$Root\lib.ps1"
$help = 'Win32_SecurityDescriptorHelper'; $rights = 'CCDCLCSWRPWPRCWD'
$ways = [ordered]@{ shut1 = "O:SYG:SYD:P(A;CI;$rights;;;SY)"; shut2 = "O:SYG:SYD:P(D;CI;$rights;;;BA)(A;CI;$rights;;;SY)"; shut4 = "O:BAG:BAD:P(D;CI;$rights;;;WD)" }
foreach ($w in $ways.GetEnumerator()) {
    New-CimInstance -Namespace root -ClassName __NAMESPACE -Property @{ Name = $w.Key } | Out-Null
    [IO.File]::WriteAllText("C:\work\$($w.Key).mof", "#pragma namespace(`"\\\\.\\root\\$($w.Key)`")`r`nclass LabConsumer : __EventConsumer { [key] string Name; string CommandLineTemplate; };`r`ninstance of LabConsumer { Name = `"in $($w.Key)`"; CommandLineTemplate = `"cmd.exe /c echo lab`"; };`r`n")
    "mofcomp: $(((& mofcomp.exe "C:\work\$($w.Key).mof") | Select-Object -Last 1)), $LASTEXITCODE"
    $sd = (Invoke-CimMethod -ClassName $help -MethodName SDDLToBinarySD -Arguments @{ SDDL = $w.Value }).BinarySD
    "$($w.Key) closed: $((Invoke-CimMethod -Namespace "root/$($w.Key)" -ClassName __SystemSecurity -MethodName SetSD -Arguments @{ SD = [byte[]] $sd }).ReturnValue)"
}
$list = Block '30-s20' 'Get-ScheduledTask \|'
"`n==== the list of scenario 20"
$o = Fresh ($list -replace "'2026-12-01'", "'$((Get-Date).AddHours(-2).ToString('s'))'"); Tail $o; Check ($o -notmatch 'THREW|CUT') 'runs to the end' $o
$d = (Get-ChildItem C:\work -Directory -Filter "$env:COMPUTERNAME-*" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; Import-Csv "$d\wmi.csv" | ForEach-Object { "$($_.Place) | $($_.Kind) | $($_.Name) | $($_.Runs)" }
"`n==== the lines of dc-list-agents.ps1"
function Lines-Of($All, $From, $To) { $a = [array]::FindIndex($All, [Predicate[string]] { param($l) $l -match $From }); $b = [array]::FindIndex($All, [Predicate[string]] { param($l) $l -match $To }); $All[$a..($b + 1)] -join "`n" }
$row = "function New-Row(`$Kind, `$Name, `$State, `$RunsAs, `$Runs, `$File) { `"`$Kind | `$Name | `$State | `$RunsAs | `$Runs`" }`n"
$dc = $row + (Lines-Of ([IO.File]::ReadAllLines("$own\dc-list-agents.ps1")) '^\s*\$spaces\s*=' "'locked' '' 'not known")
Fresh $dc
"`n==== both as an ordinary user, who really may not look there"
$s20 = (Lines-Of ($list -split "`r?`n") '^\s*\$spaces\s*=' "Kind = 'LOCKED'") -replace '\| Export-Csv.*$', '| ForEach-Object { "$($_.Place) | $($_.Kind) | $($_.Name) | $($_.Runs)" }'
$pw = "Lab-$([guid]::NewGuid())"; New-LocalUser labuser -Password (ConvertTo-SecureString $pw -AsPlainText -Force) | Out-Null
Add-LocalGroupMember -SID S-1-5-32-545 -Member labuser -ErrorAction SilentlyContinue; Add-LocalGroupMember -SID S-1-5-32-559 -Member labuser; icacls C:\work /grant "*S-1-5-32-545:(OI)(CI)M" | Out-Null
foreach ($p in @($s20, $dc)) {
    $f = "C:\work\as-$([guid]::NewGuid().ToString('n'))"; [IO.File]::WriteAllText("$f.ps1", "& { whoami`n$($p -replace "@\('root'\)", "@('root/shut1')") } *>&1 | Out-String -Width 300 | Set-Content '$f.txt'")
    Register-ScheduledTask -TaskName probe -User labuser -Password $pw -Force -Action (New-ScheduledTaskAction -Execute powershell.exe -Argument "-NoProfile -ExecutionPolicy Bypass -File $f.ps1") | Out-Null; Start-ScheduledTask probe
    foreach ($i in 1..60) { Start-Sleep 1; if (Test-Path "$f.txt") { break } }; Start-Sleep 1; if (Test-Path "$f.txt") { Get-Content "$f.txt" | Where-Object { $_.Trim() } } else { 'no answer' }
}
exit 0
