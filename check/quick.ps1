# One question, in a short run of its own
param([Parameter(Mandatory)] [string] $Root)
& "$Root\far.ps1" -Root $Root
"`n==== and links that lead to another computer"
. "$Root\lib.ps1"
$far = '\\127.0.0.1\labshare'; $me = $env:USERNAME; foreach ($d in 'linkdir', 'linkfile') { [void] [IO.Directory]::CreateDirectory("C:\labshare\$d"); [IO.File]::WriteAllText("C:\labshare\$d\web.config", '<?xml version="1.0"?><configuration><system.webServer><handlers><add name="lk" path="*.' + $d + '" verb="*" type="Lab.Handler, Lab" /></handlers></system.webServer></configuration>') }
[void] [IO.Directory]::CreateDirectory('C:\sites\shop\sub'); New-Item -ItemType SymbolicLink -Path C:\sites\shop\linkdir -Target "$far\linkdir" | Out-Null; New-Item -ItemType SymbolicLink -Path C:\sites\shop\sub\web.config -Target "$far\linkfile\web.config" | Out-Null
Get-Item C:\sites\shop\linkdir, C:\sites\shop\sub\web.config | ForEach-Object { "$($_.FullName) | $($_.Attributes) | $($_.LinkType) | $($_.Target)" }
$t = Get-Date; Get-ChildItem -LiteralPath C:\sites\shop -Recurse -Force -Filter web.config | ForEach-Object { "found: $($_.FullName)" }; Start-Sleep 2
function Seen($Since) { @(Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 5140, 5145; StartTime = $Since } -ErrorAction SilentlyContinue | ForEach-Object { $x = @{}; ([xml] $_.ToXml()).Event.EventData.Data | ForEach-Object { $x[$_.Name] = $_.'#text' }; if ($x.ShareName -like '*labshare' -and $x.SubjectUserName -eq $me) { "$($x.RelativeTargetName)" } } | Sort-Object -Unique) -join ', ' }
"the search alone opened: $(Seen $t)"
$t = Get-Date; $o = Fresh (Fill 'iis-look.ps1' @{}); Start-Sleep 2; "the list opened: $(Seen $t)"; ($o -split "`n") -match 'link|sub'
$t = Get-Date; $o = Fresh (Fill 'iis-save-evidence.ps1' @{ Run = '$true' }) 420; Start-Sleep 2; "the copy opened: $(Seen $t)"
exit 0
