# One question, in a short run of its own: does IIS follow links inside the folder of a site, and settings files behind them?
param([Parameter(Mandatory)] [string] $Root)
. "$Root\lib.ps1"
Sites; "sites: $(Codes)"
foreach ($d in 'hidden', 'files') { [void] [IO.Directory]::CreateDirectory("C:\work\$d"); Set-Content "C:\work\$d\x.txt" "from $d" }; icacls C:\work /grant '*S-1-5-32-568:(OI)(CI)RX' | Out-Null
[IO.File]::WriteAllText('C:\work\hidden\web.config', '<?xml version="1.0"?><configuration><system.webServer><httpProtocol><customHeaders><add name="X-Lab" value="behind-a-link" /></customHeaders></httpProtocol></system.webServer></configuration>')
Copy-Item C:\sites\shop\who.aspx C:\work\hidden\who.aspx
New-Item -ItemType Junction -Path C:\sites\shop\junc -Target C:\work\hidden | Out-Null; New-Item -ItemType SymbolicLink -Path C:\sites\shop\sym -Target C:\work\hidden | Out-Null
New-Item -ItemType SymbolicLink -Path C:\sites\shop\one.txt -Target C:\work\files\x.txt | Out-Null
[void] [IO.Directory]::CreateDirectory('C:\sites\shop\conf'); Set-Content C:\sites\shop\conf\x.txt 'from conf'; New-Item -ItemType SymbolicLink -Path C:\sites\shop\conf\web.config -Target C:\work\hidden\web.config | Out-Null
foreach ($u in 'junc/x.txt', 'junc/who.aspx', 'sym/x.txt', 'sym/who.aspx', 'one.txt', 'conf/x.txt') { "{0,-16} {1}" -f $u, ((& curl.exe -s -m 60 -i "http://127.0.0.1:8082/$u" | Where-Object { $_ -match '^(HTTP|X-Lab|from|this page)' }) -join ' | ') }
"search: $((Get-ChildItem -LiteralPath C:\sites\shop -Recurse -Force -Filter web.config | ForEach-Object { $_.FullName }) -join ', ')"
"can an ordinary user, or a site itself, make one? A junction needs no right, a symbolic link does: $((whoami /priv) -match 'SeCreateSymbolicLink')"
