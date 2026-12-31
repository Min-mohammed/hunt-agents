# One question, in a short run of its own: does the first check for a Windows computer find what it should, and stay quiet where nothing is?
param([Parameter(Mandatory)] [string] $Root)
$ErrorActionPreference = 'Continue'
$file = "$Root\text\onprem\machine-first-check.ps1"
# Windows writes down every script that runs. The check must not find itself in there
$k = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\PowerShell\ScriptBlockLogging'; New-Item $k -Force | Out-Null; Set-ItemProperty $k EnableScriptBlockLogging 1
& "$Root\on.ps1" | Select-String 'RealTimeProtectionEnabled|rules that block|Windows PowerShell'
function Go($T, [scriptblock] $Do) { "`n================ $T"; $w = [Diagnostics.Stopwatch]::StartNew(); & $Do; "---------------- $([int] $w.Elapsed.TotalSeconds) seconds" }
$text = Get-Content -LiteralPath $file -Raw
Go 'quiet, as a file' { powershell.exe -NoProfile -ExecutionPolicy Bypass -File $file 2>&1 | ForEach-Object { "$_" } }
Go 'quiet, once more, called from another command. It must not find its own runs' { 1..2 | ForEach-Object { powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "& '$file'" 2>&1 | ForEach-Object { "$_" } | Select-Object -First 8 } }
"parts of a script in the log: $(@(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-PowerShell/Operational'; Id = 4104 } | Where-Object { $_.Properties[1].Value -gt 1 -and $_.Properties[2].Value -like '*antifox*' }).Count)"

# what an attack could leave
New-Service -Name 'artx-svc' -BinaryPathName 'C:\Windows\System32\cmd.exe /c exit' | Out-Null
Register-ScheduledTask -TaskName 'ArtexProbe' -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit') | Out-Null
Register-ScheduledTask -TaskName 'Sync' -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c C:\Users\Public\artx9.cmd') | Out-Null
$pw = ConvertTo-SecureString "Aa1!$([guid]::NewGuid())" -AsPlainText -Force
New-LocalUser 'artex-i8831' -Password $pw | Out-Null; Add-LocalGroupMember -SID 'S-1-5-32-544' -Member 'artex-i8831'
New-LocalUser 'reader' -Password $pw | Out-Null; Add-LocalGroupMember -SID 'S-1-5-32-545' -Member 'reader' -ErrorAction SilentlyContinue
foreach ($f in 'C:\Windows\Temp\artx_1.txt', 'C:\Users\Public\artx2.ps1', 'C:\Windows\Temp\zz11965_probe.txt', 'C:\Users\Public\cortex.txt', 'C:\Users\Public\zzz-notes.txt') { Set-Content -LiteralPath $f 'x' }
powershell.exe -NoProfile -Command Write-Output OKQUOTED | Out-Null
powershell.exe -NoProfile -EncodedCommand ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes('Write-Output OKENC'))) | Out-Null
New-EventLog -LogName Application -Source SQLSERVERAGENT -ErrorAction SilentlyContinue; Write-EventLog -LogName Application -Source SQLSERVERAGENT -EventId 208 -EntryType Warning -Message "SQL Server Scheduled Job 'zz201_136494' (0x00) - Status: Failed"
$d = 'C:\inetpub\logs\LogFiles\W3SVC1'; [void] [IO.Directory]::CreateDirectory($d); [void] [IO.Directory]::CreateDirectory('C:\inetpub\wwwroot\up'); Set-Content 'C:\inetpub\wwwroot\up\img.aspx' 'x'
Set-Content "$d\u_ex261230.log" "#Software: Microsoft Internet Information Services 10.0", "#Fields: date time s-ip cs-method cs-uri-stem cs-uri-query s-port cs-username c-ip cs(User-Agent) cs(Referer) sc-status sc-substatus sc-win32-status time-taken",
    '2026-12-30 10:00:00 10.0.0.4 GET / - 443 - 198.51.100.24 artex-auth-pentest - 404 0 2 15', '2026-12-30 10:00:01 10.0.0.4 GET /login - 443 - 198.51.100.24 artex-auth-pentest - 200 0 0 15', '2026-12-30 10:00:02 10.0.0.4 GET /artex-paint - 443 - 203.0.113.9 Mozilla/5.0+(Windows+NT+10.0) - 200 0 0 15', '2026-12-30 10:00:03 10.0.0.4 GET / - 443 - 203.0.113.7 norma/0.9 - 403 0 0 15', '2026-12-30 10:00:04 10.0.0.4 GET / - 443 - 203.0.113.8 Mozilla/5.0+ARTeX - 500 0 0 15'
Set-Content C:\Users\Public\artx2.ps1 'Start-Sleep 90'; Start-Process powershell.exe -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File C:\Users\Public\artx2.ps1' -WindowStyle Hidden
Start-Sleep 15
function State { (@(Get-CimInstance Win32_Service | ForEach-Object { "$($_.Name) $($_.StartMode) $($_.PathName)" }) + @(Get-ScheduledTask | ForEach-Object { "$($_.TaskPath)$($_.TaskName) $($_.State)" }) + @(Get-LocalUser | ForEach-Object { "$($_.Name) $($_.Enabled)" }) + @(Get-ChildItem C:\inetpub, C:\Users\Public -Recurse -Force -File | ForEach-Object { "$($_.FullName) $($_.Length) $($_.LastWriteTime.Ticks)" })) -join "`n" }
$was = State
Go 'with traces, as a file' { powershell.exe -NoProfile -ExecutionPolicy Bypass -File $file 2>&1 | ForEach-Object { "$_" } }
Go 'with traces, as pasted text' { $text | powershell.exe -NoProfile -Command - 2>&1 | ForEach-Object { "$_" } | Select-Object -Last 14 }
"nothing changed: $($was -eq (State))"
Compare-Object ($was -split "`n") ((State) -split "`n") | ForEach-Object { "  $($_.SideIndicator) $($_.InputObject)" }
Go 'without administrator rights' {
    $c = New-Object Management.Automation.PSCredential("$env:COMPUTERNAME\reader", $pw); Copy-Item $file C:\Users\Public\check.ps1; icacls C:\Users\Public\check.ps1 /grant '*S-1-5-32-545:R' | Out-Null
    $p = Start-Process powershell.exe -Credential $c -WorkingDirectory C:\Users\Public -ArgumentList '-NoProfile -ExecutionPolicy Bypass -Command "& C:\Users\Public\check.ps1 *> C:\Users\Public\Documents\out.txt"' -PassThru -Wait; Get-Content C:\Users\Public\Documents\out.txt
}
"what Defender says: $(@(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Defender/Operational'; Id = 1116, 1117, 1121, 1122 } -ErrorAction SilentlyContinue).Count)"
Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Defender/Operational'; Id = 1116, 1117, 1121, 1122 } -ErrorAction SilentlyContinue | Select-Object -First 5 | ForEach-Object { ($_.Message -replace '\s+', ' ').Substring(0, 300) }
exit 0
