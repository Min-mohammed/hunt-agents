param($Script)
# A site whose folder has brackets in its name. In the lab, Get-WebFilePath gave nothing for it, and the IIS provider can't set a value there
$ErrorActionPreference = 'Stop'
$root = "/tmp/keys-" + [guid]::NewGuid(); $global:shop = (New-Item -ItemType Directory "$root/shop [live]").FullName; $global:plain = (New-Item -ItemType Directory "$root/plain").FullName
$env:ProgramFiles = $root; $env:windir = $root
Set-Content -LiteralPath "$global:shop/web.config" '<configuration><system.web><compilation debug="false" /></system.web></configuration>'
"pwsh $($PSVersionTable.PSVersion); shop: $global:shop"
Add-Type -TypeDefinition @'
namespace Lab { public class Keys { public string ValidationKey = "AutoGenerate,IsolateApps"; public string DecryptionKey = "AutoGenerate,IsolateApps"; public Info SectionInformation = new Info(); public El ElementInformation = new El(); }
 public class Info { public bool IsProtected; public string ConfigSource = ""; } public class El { public string Source; } }
'@
$global:key = @{}                       # what ASP.NET would answer for a folder: read from the file, like the real one
function global:Read-Keys($Folder) { $k = New-Object Lab.Keys; $f = "$Folder/web.config"; if ([IO.File]::Exists($f)) { $m = ([xml] [IO.File]::ReadAllText($f)).SelectSingleNode('//machineKey'); if ($m) { if ($m.validationKey) { $k.ValidationKey = $m.validationKey }; if ($m.decryptionKey) { $k.DecryptionKey = $m.decryptionKey }; $k.ElementInformation.Source = $f } }; $k }
function global:Import-Module { }
function global:Add-Type { }
function global:icacls { }
function global:Get-ChildItem { param([Parameter(Position = 0)] $Path) if ("$Path" -eq 'IIS:\Sites') { [pscustomobject]@{ Name = 'shop2'; applicationPool = 'p'; physicalPath = $global:shop }; [pscustomobject]@{ Name = 'plain'; applicationPool = 'p'; physicalPath = $global:plain } } else { Microsoft.PowerShell.Management\Get-ChildItem @PSBoundParameters } }
function global:Get-Item { param([Parameter(Position = 0)] $Path) if ("$Path" -like 'IIS:*') { [pscustomobject]@{ managedRuntimeVersion = 'v4.0' } } }
function global:Get-WebApplication { }
function global:Get-WebFilePath($Path) { if ($Path -like '*plain*') { [pscustomobject]@{ FullName = $global:plain } } }        # nothing for a folder with brackets, as seen in the lab
function global:Set-WebConfigurationProperty { param($PSPath, $Filter, $Name, $Value)
    $folder = if ($PSPath -like '*plain*') { $global:plain } else { $global:shop }; $f = "$folder/web.config"
    if ($global:mode -eq 'refuses') { throw 'Illegal characters in path.' }; if ($global:mode -eq 'silent') { return }
    $x = [xml] $(if ([IO.File]::Exists($f)) { [IO.File]::ReadAllText($f) } else { '<configuration><system.web></system.web></configuration>' })
    $m = $x.SelectSingleNode('//machineKey'); if (-not $m) { $m = $x.CreateElement('machineKey'); [void] $x.SelectSingleNode('//system.web').AppendChild($m) }
    $m.SetAttribute($Name, $Value); $x.Save($f) }
$text = (Get-Content $Script -Raw) -replace '(?m)^if \(\$PSVersionTable.*$', '' -replace '(?m)^if \(-not \(\[Security.*$', '' -replace '\[Web\.Configuration\.WebConfigurationManager\]::OpenWebConfiguration\(\$Of\.Path, \$Of\.Site\)\.GetSection\(''system\.web/machineKey''\)', 'Read-Keys $Of.Folder'
if ($text -match 'WebConfigurationManager') { throw 'the reader was not replaced' }
function Run($Action, $Site) { "---- $Action $Site ($global:mode)"; $t = $text -replace "(?m)^\`$Action = .*$", "`$Action = '$Action'" -replace "(?m)^\`$Site   = .*$", "`$Site   = '$Site'"; try { & ([scriptblock]::Create($t)) } catch { "THREW: $($_.Exception.Message)" } }
function File($F) { if ([IO.File]::Exists("$F/web.config")) { [IO.File]::ReadAllText("$F/web.config") -replace '\s+', ' ' -replace '([0-9A-F]{6})[0-9A-F]+', '$1..' } else { '(no file)' } }
$first = File $global:shop
foreach ($global:mode in 'refuses', 'silent', 'works') { foreach ($s in 'shop2', 'plain') { Run replace $s; "   file: $(File $(if ($s -eq 'plain') { $global:plain } else { $global:shop }))" } }
Run look x; Run undo shop2; "as before: $((File $global:shop) -eq $first)"; Run undo plain
