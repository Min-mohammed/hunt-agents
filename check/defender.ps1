# Does Microsoft Defender let every script of the site run? None of them is carried out here: PowerShell reads each one, and shows it to Defender before it does
param([Parameter(Mandatory)] [string] $Folder, [string] $Site)
$ErrorActionPreference = 'Continue'
$cmd = "$env:ProgramFiles\Windows Defender\MpCmdRun.exe"; $from = Get-Date
$work = (New-Item -ItemType Directory (Join-Path $env:RUNNER_TEMP ('d' + [guid]::NewGuid().ToString('N')))).FullName
$refused = 'ScriptContainedMaliciousContent|malicious content|contains a virus|unwanted software'
function Read-File([string] $Text) {      # as a file, the way a download is run
    $f = Join-Path $work ([guid]::NewGuid().ToString('N') + '.ps1'); [IO.File]::WriteAllText($f, $Text, [Text.Encoding]::ASCII)
    $said = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $f 2>&1 | Out-String
    if ($said -match $refused -or -not (Test-Path $f)) { 'BLOCKED' } elseif ($said.Trim() -eq 'read to the end') { 'fine' } else { "UNCLEAR: $($said.Trim())" }
}
function Read-Text([string] $Text) {      # without a file, the way a text is pasted into a window
    try { $said = & ([scriptblock]::Create($Text)); if ("$said" -eq 'read to the end') { 'fine' } else { "UNCLEAR: $said" } } catch { if ("$($_.FullyQualifiedErrorId) $_" -match $refused) { 'BLOCKED' } else { "UNCLEAR: $_" } }
}
# Without these two being blocked, the rest would say nothing. It is the text that Microsoft made for such a test
$sample = "'AMSI Test Sample: 7e72c3ce-861b-" + "4339-8740-0ac1484c1386'; 'read to the end'"
$control = (Read-File $sample), (Read-Text $sample); "controls: as a file $($control[0]), as a text $($control[1])"

$bad = @(); $n = 0
foreach ($f in Get-ChildItem $Folder -Recurse -Filter *.ps1 | Sort-Object FullName) {
    $n++; $text = [IO.File]::ReadAllText($f.FullName)
    $e = $null; [void] [Management.Automation.Language.Parser]::ParseInput("`$null = {`r`n$text`r`n}", [ref] $null, [ref] $e)
    # as code that isn't run. A block with something left to fill in isn't code yet, so that one goes in as a comment
    $whole = if ($e) { "'read to the end'`r`n<#`r`n" + $text.Replace('#>', '# >') + "`r`n#>`r`n`$null = 1" } else { "`$null = {`r`n$text`r`n}`r`n'read to the end'" }
    if ($e) { $comments++ }
    foreach ($said in ('as a file: ' + (Read-File $whole)), ('as a text: ' + (Read-Text $whole))) { if ($said -notlike '*: fine') { $bad += "$($f.FullName.Substring((Get-Item $Folder).FullName.Length + 1)) $said" } }
}
"$n texts read as a file and as a text ($comments of them as a comment), $($bad.Count) not fine"; $bad
$dirty = 0
foreach ($place in @($Folder) + @($Site | Where-Object { $_ })) {
    "---- a scan of $(@(Get-ChildItem $place -Recurse -File).Count) files in $place"
    & $cmd -Scan -ScanType 3 -File (Get-Item $place).FullName -DisableRemediation | Out-String; "exit $LASTEXITCODE"; if ($LASTEXITCODE) { $dirty++ }
}
"---- what Defender wrote down"
$found = @(Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -ge $from -and "$($_.Resources)" -notlike "*$work*" }); "$($found.Count) things besides the controls"; $found | Format-List ThreatID, ProcessName, Resources, InitialDetectionTime | Out-String -Width 300
Get-MpThreat | Format-List ThreatName, ThreatID | Out-String -Width 300
Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Defender/Operational'; Id = 1121, 1122, 1116, 1117; StartTime = $from } -ErrorAction SilentlyContinue | ForEach-Object { "$($_.TimeCreated.ToString('HH:mm:ss')) $($_.Id) $(($_.Message -replace '\s+', ' ').Substring(0, [math]::Min(420, ($_.Message -replace '\s+', ' ').Length)))" }
if (($control | Where-Object { $_ -ne 'BLOCKED' })) { "A CONTROL WASN'T BLOCKED, so this proves nothing"; exit 1 }
if ($bad -or $dirty -or $found) { exit 1 }
