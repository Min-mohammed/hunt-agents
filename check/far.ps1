# Web sites whose folder is on another computer. Opening one signs the administrator in over there, and that computer can be the attacker's.
# So the scripts must leave them alone, unless the file server is named at the top. Who opened what, the security log of the "other" computer says
param([Parameter(Mandatory)] [string] $Root)
. "$Root\lib.ps1"
Sites; Import-Module WebAdministration
$far = '\\127.0.0.1\labshare'; $me = $env:USERNAME
function Settings($Name, $Extra) { "<?xml version=`"1.0`"?>$Extra<configuration><system.webServer><handlers><add name=`"$Name`" path=`"*.$Name`" verb=`"*`" type=`"Lab.Handler, Lab`" /></handlers></system.webServer></configuration>" }
foreach ($d in 'site', 'app', 'vdir', 'env', 'slash', 'long', 'logs', 'linkdir', 'linkfile', 'linkroot', 'linkconf') { [void] [IO.Directory]::CreateDirectory("C:\labshare\$d"); if ($d -ne 'logs') { [IO.File]::WriteAllText("C:\labshare\$d\web.config", (Settings $d)) } }
foreach ($d in 'near', 'local', 'dtd', 'drive', 'hidden', 'realroot') { [void] [IO.Directory]::CreateDirectory("C:\sites\$d"); [IO.File]::WriteAllText("C:\sites\$d\web.config", (Settings $d $(if ($d -eq 'dtd') { "<!DOCTYPE configuration SYSTEM `"$far\x.dtd`">" }))) }
$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value; New-SmbShare -Name labshare -Path C:\labshare -FullAccess $all | Out-Null; icacls C:\labshare /grant '*S-1-1-0:(OI)(CI)F' | Out-Null
foreach ($g in '{0CCE9224-69AE-11D9-BED3-505054503030}', '{0CCE9244-69AE-11D9-BED3-505054503030}') { auditpol /set /subcategory:$g /success:enable /failure:enable | Out-Null }
[Environment]::SetEnvironmentVariable('LABFAR', $far, 'Machine'); $env:LABFAR = $far; subst X: C:\sites\drive
# links, which IIS follows: to a folder and a file over there, and to a folder of this server
foreach ($d in 'shop\sub', 'linkconf') { [void] [IO.Directory]::CreateDirectory("C:\sites\$d") }
foreach ($l in @('shop\linkdir', "$far\linkdir"), @('shop\sub\web.config', "$far\linkfile\web.config"), @('linkroot', "$far\linkroot"), @('linkconf\web.config', "$far\linkconf\web.config")) { New-Item -ItemType SymbolicLink -Path "C:\sites\$($l[0])" -Target $l[1] | Out-Null }
foreach ($l in @('shop\junc', 'C:\sites\hidden'), @('juncroot', 'C:\sites\realroot')) { New-Item -ItemType Junction -Path "C:\sites\$($l[0])" -Target $l[1] | Out-Null }
& {
    & $appcmd add site /name:far '/bindings:http/*:8083:' "/physicalPath:$far\site" "/logFile.directory:$far\logs"; & $appcmd set app far/ /applicationPool:shop
    foreach ($a in @('/farapp', "$far\app"), @('/local', 'C:\sites\local'), @('/dtd', 'C:\sites\dtd'), @('/linkconf', 'C:\sites\linkconf')) { & $appcmd add app /site.name:shop "/path:$($a[0])" "/physicalPath:$($a[1])"; & $appcmd set app "shop$($a[0])" /applicationPool:shop }
    foreach ($v in @('/farvdir', "$far\vdir"), @('/env', '%LABFAR%\env'), @('/slash', '//127.0.0.1/labshare/slash'), @('/long', '\\?\UNC\127.0.0.1\labshare\long'), @('/odd', 'C:\a|b'), @('/drive', 'X:\'), @('/linkroot', 'C:\sites\linkroot'), @('/juncroot', 'C:\sites\juncroot')) { & $appcmd add vdir /app.name:shop/ "/path:$($v[0])" "/physicalPath:$($v[1])" }
    & $appcmd add app /site.name:shop /path:/farvdir/near /physicalPath:C:\sites\near; & $appcmd set app shop/farvdir/near /applicationPool:shop
    & $appcmd set site intranet '/logFile.directory:C:\a|b'
} 2>&1 | Where-Object { "$_" -match 'ERROR' }
Get-WebConfiguration '/system.applicationHost/sites/site/application/virtualDirectory' -PSPath 'MACHINE/WEBROOT/APPHOST' | ForEach-Object { "   $($_.ItemXPath -replace '^.*?site\[', 'site[')  $($_.physicalPath)" }
# runs one, and says what I opened on the share meanwhile
function Watch($File, $Set) {
    Start-Sleep 1; $t = Get-Date; $script:said = Fresh (Fill $File $Set) 420; Start-Sleep 2
    $script:seen = @(Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 5140, 5145; StartTime = $t } -ErrorAction SilentlyContinue | ForEach-Object {
        $x = @{}; ([xml] $_.ToXml()).Event.EventData.Data | ForEach-Object { $x[$_.Name] = $_.'#text' }; if ($x.ShareName -like '*labshare' -and $x.SubjectUserName -eq $me) { "$($x.RelativeTargetName)" } } | Sort-Object -Unique)
    "`n==== $File $(($Set.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ' ')"; $script:said; "   opened on the other computer: $(if ($script:seen) { $script:seen -join ', ' } else { 'nothing' })"
}
$t = Get-Date; [void] (Test-Path "$far\site\web.config"); Start-Sleep 2; Check (@(Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 5145; StartTime = $t } -ErrorAction SilentlyContinue).Count) 'the log of the other computer shows who opens a file there'
$away = 'labshare[\\/]site', 'labshare[\\/]app', 'labshare[\\/]vdir', 'labshare[\\/]env', 'labshare[\\/]slash', 'labshare[\\/]long', 'C:\\sites\\linkroot'; $there = 'site', 'app', 'vdir', 'env', 'slash', 'long', 'linkroot'; $k0 = Conf; $f0 = (Get-FileHash C:\labshare\site\web.config).Hash

Watch 'iis-look.ps1' @{}
Check (-not $script:seen -and $script:said -notmatch 'THREW|CUT') 'the list opens nothing over there' ($script:seen -join ', ')
$no = ($script:said -split "`n" | Where-Object { $_ -match '^NOT OPENED, on another computer: ' }) -join ' '; Check (-not ($away | Where-Object { $no -notmatch "$_\b" }) -and $no -match "Is '127\.0\.0\.1' yours") 'and names every folder that it left alone' $no
Check ($script:said -match 'local \*\.local' -and $script:said -match 'dtd \*\.dtd' -and $script:said -match 'drive \*\.drive' -and $script:said -match "I can't open C:\\a\|b" -and $script:said -match 'realroot \*\.realroot' -and $script:said -notmatch '\*\.(site|app|vdir|env|slash|long|linkdir|linkfile|linkroot|linkconf)\b') 'the folders on this server are on it as before, also behind a link' $script:said
$l = ($script:said -split "`n== " | Where-Object { $_ -match '^Links in the folders' }) -replace ' +', ' '
Check ($l -match 'C:\\sites\\shop\\linkdir \\\\127\.0\.0\.1\\labshare\\linkdir' -and $l -match 'C:\\sites\\shop\\sub\\web\.config \\\\127' -and $l -match 'C:\\sites\\linkconf\\web\.config \\\\127' -and $l -match 'C:\\sites\\shop\\junc C:\\sites\\hidden') 'and every link that it does not follow has a line, with the place it leads to' $l
Watch 'iis-look.ps1' @{ FileServers = "@('127.0.0.1')" }
Check (-not ($there | Where-Object { $script:said -notmatch "\*\.$_\b" }) -and $script:said -notmatch 'NOT OPENED|THREW|CUT') 'with the file server named, it reads all of them' $script:said

Watch 'iis-machine-keys.ps1' @{}
Check (-not $script:seen -and $script:said -notmatch 'THREW|CUT') 'the look at the keys opens nothing over there' ($script:seen -join ', ')
Check (@('far', 'shop/farapp', 'shop/farvdir/near', 'shop/linkconf' | Where-Object { $script:said -match "(?m)^$_ +NOT OPENED" }).Count -eq 4 -and $script:said -match '(?m)^shop +set, mark' -and $script:said -match '(?m)^shop/local +set, mark') 'and says so for each of the four' $script:said
Watch 'iis-machine-keys.ps1' @{ FileServers = "@('127.0.0.1')" }
Check ($script:seen -and $script:said -notmatch 'NOT OPENED|THREW|CUT') 'with the file server named, it reads all of them' $script:said
Watch 'iis-machine-keys.ps1' @{ Action = "'replace'"; Site = "'far'" }
Check (-not $script:seen -and $script:said -match 'THREW: Nothing was changed\. .*is on another computer' -and (Get-FileHash C:\labshare\site\web.config).Hash -eq $f0) 'new keys for a site over there: refused, and nothing opened' $script:said
Watch 'iis-machine-keys.ps1' @{ Action = "'replace'"; Site = "'shop'" }
Check (-not $script:seen -and (Conf) -ne $k0 -and $script:said -match 'signing key set' -and $script:said -match 'NOT READ.*shop/farapp, because .*is on another computer') 'new keys for a site of this server: done, and nothing opened over there' "$($script:seen -join ', ') $script:said"
Watch 'iis-machine-keys.ps1' @{ Action = "'undo'"; Site = "'shop'" }
Check (-not $script:seen -and (Conf) -eq $k0) 'and back' "$($script:seen -join ', ') $script:said"
Watch 'iis-machine-keys.ps1' @{ Action = "'replace'"; Site = "'far'"; FileServers = "@('127.0.0.1')" }
Check ($script:said -match 'signing key set' -and (Get-FileHash C:\labshare\site\web.config).Hash -ne $f0) 'with the file server named, the site over there gets its new keys' $script:said
Watch 'iis-machine-keys.ps1' @{ Action = "'undo'"; Site = "'far'"; FileServers = "@('127.0.0.1')" }
Check ((Get-FileHash C:\labshare\site\web.config).Hash -eq $f0) 'and its old ones back' $script:said

Watch 'iis-save-evidence.ps1' @{}
Check (-not $script:seen -and $script:said -match 'NOT OPENED, on another computer: .*labshare\\logs\\W3SVC' -and $script:said -notmatch 'THREW|CUT') 'the practice run of the copy opens nothing over there, not even the log' "$($script:seen -join ', ') $script:said"
Watch 'iis-save-evidence.ps1' @{ Run = '$true' }; $here = (Get-ChildItem C:\IR -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
Check (-not $script:seen -and $script:said -match 'NOT COMPLETE' -and $script:said -match '(?m)^ +C:\\a\|b' -and $script:said -match 'C:\\sites\\shop\\junc, a link to C:\\sites\\hidden' -and $script:said -match 'sub\\web\.config, a link to \\\\127' -and $script:said -notmatch 'THREW|CUT') 'the copy opens nothing over there, and says that it is not complete' "$($script:seen -join ', ') $script:said"
Check ($here -and (Test-Path "$here\settings\C\sites\local\web.config") -and (Test-Path "$here\settings\X\web.config") -and (Test-Path "$here\hashes.csv") -and -not (Get-ChildItem "$here\settings" -Recurse -Filter web.config | Where-Object { $_.FullName -match 'labshare' })) 'the settings of this server are in it'
Watch 'iis-save-evidence.ps1' @{ Run = '$true'; FileServers = "@('127.0.0.1')" }; $here = (Get-ChildItem C:\IR -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; $got = @(Get-ChildItem "$(if ($here) { $here } else { 'C:\sites\drive' })\settings" -Recurse -Filter web.config | Where-Object { $_.FullName -match 'labshare' } | ForEach-Object { $_.FullName.Substring($here.Length) }); $got
Check ($got.Count -eq 6 -and (Test-Path "$here\settings\C\sites\linkroot\web.config") -and $script:said -notmatch 'NOT OPENED|THREW|CUT') 'with the file server named, the settings from over there are in it too' "$($got.Count) $script:said"
foreach ($a in "'look'", "'stop'", "'undo'") { Watch 'iis-stop-sites.ps1' @{ Action = $a }; Check (-not $script:seen -and $script:said -notmatch 'THREW|CUT') "stopping the sites, $($a): opens nothing over there" ($script:seen -join ', ') }
"`nTOTAL $script:pass passed, $script:fail failed, $([int] ((Get-Date) - $from).TotalSeconds) seconds"
if ($script:fail) { exit 1 }
