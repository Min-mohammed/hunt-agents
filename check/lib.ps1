# What the checks share
$own = "$Root\text\onprem"      # the scripts as people download them
$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'; $from = Get-Date; $script:pass = 0; $script:fail = 0
[void] [IO.Directory]::CreateDirectory('C:\work'); Set-Location C:\work
function Check($Ok, $Name, $Got) { if ($Ok) { $script:pass++; "PASS  $Name" } else { $script:fail++; "FAIL  $Name  -- got: $(("$Got".Trim() -replace '\s+', ' '))" } }
function Fill($File, $Set) { (@([IO.File]::ReadAllLines("$own\$File") | ForEach-Object { $l = $_; foreach ($k in $Set.Keys) { if ($l -match "^\`$$k\s*=") { $l = "`$$k = $($Set[$k])" } }; $l }) -join "`r`n") }
function Block($Page, $Word) { $b = @(Get-ChildItem "$Root\text\page\$Page-*.ps1" | ForEach-Object { [IO.File]::ReadAllText($_.FullName) } | Where-Object { $_ -match $Word }); if ($b.Count -eq 1) { $b[0] } else { throw "$($b.Count) blocks of $Page have $Word in them" } }
# as a person does it: a file, in a new window
function Fresh([string] $Text, [int] $Limit = 240) {
    $f = "C:\work\$([guid]::NewGuid().ToString('n'))"; [IO.File]::WriteAllText("$f.ps1", $Text)
    [IO.File]::WriteAllText("$f-w.ps1", "Set-Location C:\work; try { & '$f.ps1' *>&1 | Out-String -Stream -Width 220 | Set-Content '$f.out' -Encoding UTF8 } catch { `"THREW: `$_`" | Add-Content '$f.out' -Encoding UTF8 }")
    $p = Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$f-w.ps1" -NoNewWindow -PassThru
    $late = -not $p.WaitForExit($Limit * 1000); if ($late) { taskkill.exe /t /f /pid $p.Id 2>&1 | Out-Null }
    $said = if (Test-Path "$f.out") { (Get-Content "$f.out" -Encoding UTF8 | Where-Object { "$_".Trim() }) -join "`n" }; if ($late) { "$said`nCUT after $Limit seconds" } else { "$said" }
}
function Tail($Text, $Lines = 12) { ($Text -split "`n" | Select-Object -Last $Lines) -join "`n" }
$appcmd = "$env:windir\System32\inetsrv\appcmd.exe"
function Codes { (8081, 8082 | ForEach-Object { "$_=$(& curl.exe -s --connect-timeout 2 -m 60 -o NUL -w '%{http_code}' "http://127.0.0.1:$_/who.aspx")" }) -join ' ' }
function Conf { (Get-FileHash C:\sites\shop\web.config).Hash }
function Events($Since) { @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Defender/Operational'; Id = 1121, 1122, 1116, 1117; StartTime = $Since } -ErrorAction SilentlyContinue | ForEach-Object { "$($_.TimeCreated.ToString('HH:mm:ss')) $($_.Id) $(($_.Message -replace '\s+', ' ') -replace '^.*?(ID: |Name: )', '$1')" } | Where-Object { $_ -notmatch 'MpTest!amsi' }) }      # that one is Microsoft's own test text, from the step before
function Sites {
    "installed: $((Install-WindowsFeature Web-Server, Web-Asp-Net45, Web-Scripting-Tools, Web-Http-Logging).ExitCode)"; Start-Service W3SVC
    $aspx = '<%@ Page Language="C#" %><script runat="server">void Page_Load(object s, EventArgs e) { if (Request["go"] == "1") { System.Diagnostics.Process.Start("cmd.exe", "/c start /b C:\\work\\lsass.exe -n 900 127.0.0.1"); System.Diagnostics.Process.Start("C:\\work\\lsass.exe", "-n 901 127.0.0.1"); } Response.Write("this page runs"); }</script>'
    $key = '<?xml version="1.0"?><configuration><appSettings><add key="keep" value="me" /></appSettings><system.web><machineKey validationKey="' + 'A' * 128 + '" decryptionKey="' + 'B' * 64 + '" validation="SHA1" decryption="AES" /></system.web></configuration>'
    foreach ($x in @('intranet', 8081), @('shop', 8082)) { $name, $port = $x; $d = "C:\sites\$name"; [void] [IO.Directory]::CreateDirectory($d); [IO.File]::WriteAllText("$d\who.aspx", $aspx); [IO.File]::WriteAllText("$d\web.config", $key)
        $(& $appcmd add apppool "/name:$name" 2>&1; & $appcmd add site "/name:$name" "/bindings:http/*:${port}:" "/physicalPath:$d" 2>&1; & $appcmd set app "$name/" "/applicationPool:$name" 2>&1) | Where-Object { "$_" -match 'ERROR' } }
}
