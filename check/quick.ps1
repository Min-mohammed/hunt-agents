# A look at one question, in its own short run: which commands go to the folder of a web site when that folder is on another computer?
param([Parameter(Mandatory)] [string] $Root)
. "$Root\lib.ps1"
Sites; "sites: $(Codes)"
$share = '\\127.0.0.1\labshare'; foreach ($d in 'vdir', 'app', 'site', 'logs') { [void] [IO.Directory]::CreateDirectory("C:\labshare\$d") }
$conf = '<?xml version="1.0"?><configuration><system.webServer><handlers><add name="labline" path="*.lab" verb="*" type="Lab.Handler, Lab" /></handlers></system.webServer></configuration>'
foreach ($d in 'vdir', 'app', 'site') { [IO.File]::WriteAllText("C:\labshare\$d\web.config", $conf) }
$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value; New-SmbShare -Name labshare -Path C:\labshare -FullAccess $all | Out-Null; icacls C:\labshare /grant '*S-1-1-0:(OI)(CI)F' | Out-Null
foreach ($g in '{0CCE9224-69AE-11D9-BED3-505054503030}', '{0CCE9244-69AE-11D9-BED3-505054503030}') { auditpol /set /subcategory:$g /success:enable /failure:enable | Out-Null }
$me = $env:USERNAME
# who opened what on the share meanwhile, by the security log of the machine that has the share
function Knocks([datetime] $Since) {
    Start-Sleep 2
    @(Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 5140, 5145; StartTime = $Since } -ErrorAction SilentlyContinue | ForEach-Object {
        $x = @{}; ([xml] $_.ToXml()).Event.EventData.Data | ForEach-Object { $x[$_.Name] = $_.'#text' }
        if ($x.ShareName -like '*labshare') { [pscustomobject]@{ Who = $x.SubjectUserName; What = "$($x.RelativeTargetName)" } } })
}
function Watch($Name, [scriptblock] $Do) { Start-Sleep 1; $t = Get-Date; $r = try { & $Do 2>&1 | Out-String } catch { "THREW $_" }; $k = Knocks $t; $m = @($k | Where-Object Who -eq $me); "{0,-62} {1,3} by me: {2}   others: {3}" -f $Name, $m.Count, (($m.What | Sort-Object -Unique) -join ', '), (($k | Where-Object Who -ne $me | ForEach-Object { "$($_.Who)>$($_.What)" } | Sort-Object -Unique) -join ', '); if ($r -match 'THREW|Exception|rror') { "      $(($r.Trim() -replace '\s+', ' ').Substring(0, [math]::Min(220, ($r.Trim() -replace '\s+', ' ').Length)))" } }
Watch 'door: Test-Path of a file there' { Test-Path -LiteralPath "$share\site\web.config" }
Import-Module WebAdministration
"add: $(& $appcmd add site /name:far "/bindings:http/*:8083:" "/physicalPath:$share\site" 2>&1)"; "$(& $appcmd set app far/ /applicationPool:shop 2>&1)"
"add: $(& $appcmd add app /site.name:shop /path:/farapp "/physicalPath:$share\app" 2>&1)"; "$(& $appcmd set app shop/farapp /applicationPool:shop 2>&1)"
"add: $(& $appcmd add vdir /app.name:shop/ /path:/farvdir "/physicalPath:$share\vdir" 2>&1)"
Watch 'nothing at all' { Start-Sleep 5 }
$filter = @{ Filter = '/system.webServer/isapiFilters/filter'; PSPath = 'MACHINE/WEBROOT/APPHOST' }
Watch 'Get-ChildItem IIS:\Sites' { Get-ChildItem IIS:\Sites | Select-Object Name, State, ApplicationPool, PhysicalPath }
Watch 'Get-Item IIS:\Sites\far' { (Get-Item -LiteralPath IIS:\Sites\far).State }
Watch 'Get-WebApplication -Site shop' { Get-WebApplication -Site shop }
Watch 'Get-WebConfiguration, whole server' { Get-WebConfiguration @filter }
Watch 'Get-WebConfiguration -Location shop' { Get-WebConfiguration @filter -Location shop }
Watch 'Get-WebConfiguration -Location far' { Get-WebConfiguration @filter -Location far }
Watch 'the list of virtual directories' { Get-WebConfiguration '/system.applicationHost/sites/site/application/virtualDirectory' -PSPath 'MACHINE/WEBROOT/APPHOST' | ForEach-Object { $_.physicalPath } }
Add-Type -AssemblyName System.Web
Watch 'OpenWebConfiguration / of far' { [Web.Configuration.WebConfigurationManager]::OpenWebConfiguration('/', 'far').GetSection('system.web/machineKey').ValidationKey }
Watch 'OpenWebConfiguration /farapp of shop' { [Web.Configuration.WebConfigurationManager]::OpenWebConfiguration('/farapp', 'shop').GetSection('system.web/machineKey').ValidationKey.Length }
Watch 'OpenWebConfiguration / of shop' { [Web.Configuration.WebConfigurationManager]::OpenWebConfiguration('/', 'shop').GetSection('system.web/machineKey').ValidationKey.Length }
Watch 'Get-WebFilePath of far' { (Get-WebFilePath IIS:\Sites\far).FullName }
Watch 'Get-WebFilePath of shop' { (Get-WebFilePath IIS:\Sites\shop).FullName }
foreach ($x in @('iis-look.ps1', @{}), @('iis-machine-keys.ps1', @{}), @('iis-save-evidence.ps1', @{}), @('iis-save-evidence.ps1', @{ Run = '$true' }), @('iis-stop-sites.ps1', @{}), @('iis-stop-sites.ps1', @{ Action = "'stop'" }), @('iis-stop-sites.ps1', @{ Action = "'undo'" }), @('iis-check-updates.ps1', @{}), @('iis-machine-keys.ps1', @{ Action = "'replace'"; Site = "'shop'" }), @('iis-machine-keys.ps1', @{ Action = "'undo'"; Site = "'shop'" })) {
    $script:said = ''; "`n==== $($x[0]) $(($x[1].GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ' ')"; Watch 'the whole script' { $script:said = Fresh (Fill $x[0] $x[1]) 420; 'done' }; Tail $script:said 14
}
"`n==== a log folder on another computer"
"$(& $appcmd set site far "/logFile.directory:$share\logs" 2>&1)"; foreach ($r in $false, $true) { $script:said = ''; Watch "iis-save-evidence.ps1, Run = $r" { $script:said = Fresh (Fill 'iis-save-evidence.ps1' @{ Run = "`$$r" }) 420; 'done' }; Tail $script:said 22 }
exit 0
