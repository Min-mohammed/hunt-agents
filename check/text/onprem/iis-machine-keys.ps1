& {
$Action      = 'look'                    # 'look', 'replace' or 'undo'
$Site        = 'Default Web Site'        # the site that gets new keys, or an application below it: 'Default Web Site/app'
$Pair        = 'new'                     # 'new' makes a pair. On the next server of a farm, the file from the first one
$FileServers = @()                       # if a site has its folder on a file server of yours, the name of that server: 'files01'

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. The IIS module needs it.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
if ($Action -notin 'look', 'replace', 'undo') { throw "There is no action called '$Action'." }
Import-Module WebAdministration
Add-Type -AssemblyName System.Web
$safe = Join-Path $env:ProgramFiles 'IR\machine-keys'
# Never show a key. The first characters of its hash are enough to see whether two servers have the same one
function Get-Mark([string] $Key) { if (-not $Key -or $Key -match 'AutoGenerate') { 'made by the server' } else { $h = [Security.Cryptography.SHA256]::Create(); 'set, mark ' + ([BitConverter]::ToString($h.ComputeHash([Text.Encoding]::ASCII.GetBytes($Key.ToUpper()))) -replace '-').Substring(0, 8) } }

# The other computer that a path leads to, if you didn't name it above. Opening it would sign you in over there, and it can be the attacker's
function Get-Away([string] $Path) {
    $p = [Environment]::ExpandEnvironmentVariables($Path)
    if ($p -and $p -notmatch '^[\\/]{2}') { $p = "$((Get-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue).Target)" -replace '^UNC\\', '\\' }      # a link can lead there too
    if ($p -match '^[\\/]{2,}(?![?.][\\/][a-z]:)(?:[?.][\\/]UNC[\\/])?([^\\/]*)' -and $Matches[1] -notin $FileServers) { $Matches[1] }
}
# Every site, and every application below one. Keys can only be set for these, or for the whole server
$every = @(foreach ($s in Get-ChildItem IIS:\Sites) {
    # ASP.NET also opens the folders above an application
    $all = @(foreach ($a in $s.Collection) { foreach ($v in $a.Collection) { [pscustomobject]@{ Path = "$($a.path.TrimEnd('/'))$($v.path)".TrimEnd('/') + '/'; Folder = $v.physicalPath } } })
    foreach ($a in @([pscustomobject]@{ path = '/'; applicationPool = $s.applicationPool; PhysicalPath = $s.physicalPath }) + @(Get-WebApplication -Site $s.Name)) {
        $at = $a.path.TrimEnd('/') + '/'
        [pscustomobject]@{ Place = "$($s.Name)$($a.path.TrimEnd('/'))"; Site = $s.Name; Path = $a.path; Pool = $a.applicationPool; Folder = $a.PhysicalPath; Opens = @($a.PhysicalPath) + @($all | Where-Object { $at.StartsWith($_.Path, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { $_.Folder }) }
    }
})
# Ask ASP.NET itself which keys it uses there. It knows every file that counts, also encrypted ones
function Stop-Away($Of) { foreach ($f in $Of.Opens | ForEach-Object { $_; "$_\web.config" }) { $name = Get-Away $f; if ($name) { throw "$f is on another computer. Is '$name' yours? Then put that name into `$FileServers and run this again" } } }
function Get-Keys($Of) { Stop-Away $Of; [Web.Configuration.WebConfigurationManager]::OpenWebConfiguration($Of.Path, $Of.Site).GetSection('system.web/machineKey') }

if ($Action -eq 'look') {
    $rows = @(foreach ($e in $every) {
        try {
            $k = Get-Keys $e; $sign = Get-Mark $k.ValidationKey; $hide = Get-Mark $k.DecryptionKey
            $file = if ($k.ElementInformation.Source) { $k.ElementInformation.Source } elseif ("$sign$hide" -match 'set, ') { 'the site above it, or the whole server' }
            [pscustomobject]@{ Site = $e.Place; Signing = $sign; Encryption = $hide; File = $file }
        } catch { $no = $_.Exception.Message; [pscustomobject]@{ Site = $e.Place; Signing = $(if ($no -like '* is on another computer. *') { 'NOT OPENED' } else { 'NOT READ' }); Encryption = ''; File = $no } }
    })
    # The files for the whole server. .NET 2.0 and 3.5 have their own
    foreach ($f in Get-Item "$env:windir\Microsoft.NET\Framework*\v*\CONFIG\machine.config", "$env:windir\Microsoft.NET\Framework*\v*\CONFIG\web.config") {
        foreach ($m in ([xml] (Get-Content $f.FullName -Raw)).SelectNodes("//*[local-name()='machineKey']")) {
            $rows += [pscustomobject]@{ Site = '(whole server)'; Signing = $(if ($m.configProtectionProvider) { 'NOT READ, encrypted' } else { Get-Mark $m.validationKey }); Encryption = Get-Mark $m.decryptionKey; File = $f.FullName }
        }
    }
    ($rows | Format-Table -AutoSize -Wrap | Out-String -Width 200).Trim()
    if (-not ($rows | Where-Object { "$($_.Signing) $($_.Encryption)" -match 'set, |NOT ' })) { "`nNo site has fixed keys. The server makes its own" }
    return
}

$mine = @($every | Where-Object { $_.Place -eq $Site })
if (-not $mine) { throw "There is no site or application called $Site. There are: $(($every | ForEach-Object { $_.Place }) -join ', ')." }
try { Stop-Away $mine[0] } catch { throw "Nothing was changed. $($_.Exception.Message)" }
$path   = "IIS:\Sites\$($Site -replace '/', '\')"
$folder = (Get-WebFilePath $path).FullName
if (-not $folder) { $folder = [Environment]::ExpandEnvironmentVariables($mine[0].Folder) }      # IIS can't open a folder with brackets in its name, but it knows where it is
$config = [IO.Path]::Combine($folder, 'web.config')
$copy   = Join-Path $safe "$($Site -replace '[^\w-]', '_').config"
if ($Action -eq 'undo') {
    if (-not (Test-Path -LiteralPath $copy)) { throw "There is no earlier copy in $safe. If the site had no settings file before, take the machineKey line out of $config." }
    Copy-Item -LiteralPath $copy $config -Force; "$config is back as it was. The old keys are live again"; return
}

# Everything below this place gets the same keys, unless it has its own. So look at that too, before you change anything
$below = @($every | Where-Object { $_.Place -eq $Site -or $_.Place.StartsWith("$Site/", [StringComparison]::OrdinalIgnoreCase) })
$text  = if (Test-Path -LiteralPath $config) { Get-Content -LiteralPath $config -Raw }
if ($text -match 'Microsoft\.SharePoint' -or ($below | Where-Object { $_.Folder -match '\\Exchange Server\\|\\FrontEnd\\HttpProxy\\|\\wss\\VirtualDirectories\\|\\Web Server Extensions\\|\\Microsoft Office Servers\\' })) { throw 'This is SharePoint or Exchange. They keep their own record of these keys, so use their own command. The page has the link.' }
$old = @($below | Where-Object { (Get-Item "IIS:\AppPools\$($_.Pool)" -ErrorAction SilentlyContinue).managedRuntimeVersion -match '^v[12]\.' })
if ($old) { throw "Nothing was changed. This runs on .NET 2.0 or 3.5, which doesn't know the signing method of this script: $(($old | ForEach-Object { $_.Place }) -join ', '). The page says what to do." }
$info = try { (Get-Keys $mine[0]).SectionInformation } catch { throw "Nothing was changed. ASP.NET can't read the settings of $Site. $($_.Exception.Message)" }
if ($info.IsProtected -or $info.ConfigSource) { throw 'Nothing was changed. The keys of this site are encrypted, or in a file of their own. The page says what to do.' }

New-Item $safe -ItemType Directory -Force | Out-Null
icacls $safe /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' | Out-Null      # administrators only
if ($Pair -eq 'new') {
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    $make = { param($Bytes) $b = New-Object byte[] $Bytes; $random.GetBytes($b); [BitConverter]::ToString($b) -replace '-' }
    $new = [pscustomobject]@{ validationKey = & $make 64; decryptionKey = & $make 32 }
    $new | Export-Csv (Join-Path $safe 'pair.csv') -NoTypeInformation
} else { $new = Import-Csv $Pair }
if ($new.validationKey -notmatch '^[0-9A-F]{128}$' -or $new.decryptionKey -notmatch '^[0-9A-F]{64}$') { throw "$Pair doesn't hold a pair of keys that this script made." }

$had = Test-Path -LiteralPath $config
$was = if ($had) { , [IO.File]::ReadAllBytes($config) }
if ($had -and -not (Test-Path -LiteralPath $copy)) { Copy-Item -LiteralPath $config $copy }
try {
    Set-WebConfigurationProperty -PSPath $path -Filter system.web/machineKey -Name validation -Value 'HMACSHA256'
    Set-WebConfigurationProperty -PSPath $path -Filter system.web/machineKey -Name decryption -Value 'AES'
    Set-WebConfigurationProperty -PSPath $path -Filter system.web/machineKey -Name validationKey -Value $new.validationKey
    Set-WebConfigurationProperty -PSPath $path -Filter system.web/machineKey -Name decryptionKey -Value $new.decryptionKey
    $now = Get-Keys $mine[0]
    if ($now.ValidationKey -ne $new.validationKey -or $now.DecryptionKey -ne $new.decryptionKey) { throw "ASP.NET still uses other keys here, from $($now.ElementInformation.Source)." }
} catch {
    if ($had) { [IO.File]::WriteAllBytes($config, $was) } elseif (Test-Path -LiteralPath $config) { Remove-Item -LiteralPath $config }
    throw "$($_.Exception.Message) $config is as it was, so change its machineKey by hand."
}
"${Site}: signing key $(Get-Mark $now.ValidationKey), encryption key $(Get-Mark $now.DecryptionKey)"
"Everyone who was signed in has to sign in again."
$own = @(); $unread = @()
foreach ($b in $below | Where-Object { $_.Place -ne $Site }) {
    try { $k = Get-Keys $b; if ($k.ValidationKey, $k.DecryptionKey | Where-Object { $_ -notin $new.validationKey, $new.decryptionKey -and $_ -notmatch 'AutoGenerate' }) { $own += $b.Place } }
    catch { $unread += "$($b.Place), because $($_.Exception.Message)" }
}
if ($own) { "NOT CHANGED, because they have keys of their own: $($own -join ', '). Run this for each of them too." }
if ($unread) { "NOT READ, so look at the settings there by hand: $($unread -join ' | ')" }
"More than one server behind this address? Copy $safe\pair.csv to each, and run this there with `$Pair set to that file. Then delete the file everywhere."
}
