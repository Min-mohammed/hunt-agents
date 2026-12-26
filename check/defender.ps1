# Does Microsoft Defender let every script of the site run? None of them is carried out here: each one is read by PowerShell, which shows it to Defender first
param([Parameter(Mandatory)] [string] $Folder)
$ErrorActionPreference = 'Continue'
"Windows PowerShell $($PSVersionTable.PSVersion) on $((Get-CimInstance Win32_OperatingSystem).Caption) $([Environment]::OSVersion.Version)"
$cmd = @(Get-ChildItem "$env:ProgramData\Microsoft\Windows Defender\Platform\*\MpCmdRun.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | ForEach-Object { $_.FullName }) + "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
"Defender's command: $cmd"
# GitHub switches Defender off on its machines. Switch it on, the way it is on a server of a company
foreach ($p in (Get-MpPreference).ExclusionPath) { Remove-MpPreference -ExclusionPath $p }
Set-MpPreference -DisableRealtimeMonitoring $false -DisableScriptScanning $false -DisableBehaviorMonitoring $false -DisableIOAVProtection $false -DisableBlockAtFirstSeen $false -DisableIntrusionPreventionSystem $false -DisableArchiveScanning $false -MAPSReporting Advanced -SubmitSamplesConsent NeverSend
& $cmd -SignatureUpdate | Select-Object -Last 3
foreach ($i in 1..30) { $s = Get-MpComputerStatus; if ($s.RealTimeProtectionEnabled) { break }; Start-Sleep 2 }
$s | Format-List AMRunningMode, AMServiceEnabled, RealTimeProtectionEnabled, BehaviorMonitorEnabled, IoavProtectionEnabled, AMProductVersion, AMEngineVersion, AntivirusSignatureVersion, AntivirusSignatureLastUpdated
Get-MpPreference | Format-List DisableRealtimeMonitoring, DisableScriptScanning, MAPSReporting, CloudBlockLevel, PUAProtection, ExclusionPath

$work = (New-Item -ItemType Directory (Join-Path $env:RUNNER_TEMP ('d' + [guid]::NewGuid().ToString('N')))).FullName
function Read-It([string] $Text) {      # what PowerShell says when it is given this text as a file
    $f = Join-Path $work ([guid]::NewGuid().ToString('N') + '.ps1'); [IO.File]::WriteAllText($f, $Text, [Text.Encoding]::ASCII)
    if (-not (Test-Path $f)) { return 'BLOCKED: the file was taken away' }
    $said = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $f 2>&1 | Out-String
    if ($said -match 'ScriptContainedMaliciousContent|malicious content') { 'BLOCKED' } elseif ($said.Trim() -eq 'read to the end') { 'fine' } elseif (-not (Test-Path $f)) { 'BLOCKED: the file was taken away' } else { "UNCLEAR: $($said.Trim())" }
}
# Without this one being blocked, the rest would say nothing. It is the text that Microsoft made for such a test
$control = Read-It ("'AMSI Test Sample: 7e72c3ce-861b-" + "4339-8740-0ac1484c1386'; 'read to the end'")
"control: $control"

$bad = @(); $n = 0
foreach ($f in Get-ChildItem $Folder -Recurse -Filter *.ps1 | Sort-Object FullName) {
    $n++; $text = [IO.File]::ReadAllText($f.FullName)
    $e = $null; [void] [Management.Automation.Language.Parser]::ParseInput($text, [ref] $null, [ref] $e)
    # as code that isn't reached. A block with something left to fill in isn't code yet, so that one goes in as a comment
    $said = if ($e) { Read-It ("'read to the end'`r`n<#`r`n" + $text.Replace('#>', '# >') + "`r`n#>`r`n`$null = 1") } else { Read-It ("if (`$false) {`r`n$text`r`n}`r`n'read to the end'") }
    if ($said -ne 'fine') { $bad += "$($f.FullName.Substring((Get-Item $Folder).FullName.Length + 1)): $said" }
}
"$n texts read, $($bad.Count) not fine"; $bad
"---- a scan of the files themselves"
& $cmd -Scan -ScanType 3 -File (Get-Item $Folder).FullName -DisableRemediation | Out-String; "exit $LASTEXITCODE"
"---- what Defender wrote down"
Get-MpThreatDetection | Sort-Object InitialDetectionTime | Format-List ThreatID, ProcessName, Resources, InitialDetectionTime | Out-String -Width 300
Get-MpThreat | Format-List ThreatName, ThreatID, Resources | Out-String -Width 300
if ($control -ne 'BLOCKED') { "THE CONTROL WASN'T BLOCKED, so this proves nothing"; exit 1 }
if ($bad) { exit 1 }
