# The loops of the two scripts that switch accounts off and on, with a small stand-in for the directory: 200 at a time, one that refuses, nobody at all.
# It says nothing about Windows. That was tested on a real domain. It is here because a wrong count is easy to miss there.
param([string] $Folder)
$ErrorActionPreference = 'Stop'; $Folder = (Resolve-Path $Folder).Path
$work = Join-Path ([IO.Path]::GetTempPath()) "loops-$([guid]::NewGuid())"; New-Item $work -ItemType Directory | Out-Null; Push-Location $work
function Test-That([bool] $Good, [string] $What, $Info) { if ($Good) { "ok $What" } else { "FAIL $What $($Info | Out-String)" } }
function id($n) { '00000000-0000-0000-0000-{0:d12}' -f $n }
$saved = Get-Date; $dir = @{}; $global:orders = 0; $global:refuse = @(); $global:late = @()
1..450 | ForEach-Object { $dir[(id $_)] = [pscustomobject]@{ Name = "u$_"; On = $true; Set = $saved.AddHours(-1).ToFileTime(); ObjectGUID = [guid] (id $_); DistinguishedName = "CN=u$_,DC=x"; SID = "S-1-5-21-1-$_" } }

function Import-Module { }
function repadmin { }
function Get-ADDomain { [pscustomobject]@{ PDCEmulator = 'dc1'; DistinguishedName = 'DC=x'; DomainSID = [pscustomobject]@{ Value = 'S-1-5-21-1' } } }
function Get-ADDomainController { param($Filter, $Server) [pscustomobject]@{ HostName = 'dc1'; IsReadOnly = $false }; [pscustomobject]@{ HostName = 'dc2'; IsReadOnly = $false }; [pscustomobject]@{ HostName = 'gone'; IsReadOnly = $false } }
function Get-ADUser { param($Identity, $Server, $LDAPFilter, $SearchBase, $SearchScope, $Properties) $u = $dir.Values | Where-Object { $_.Name -eq $Identity -or $_.DistinguishedName -eq $SearchBase }; if (-not $u) { throw "Cannot find an object with identity: '$Identity'" }; [pscustomobject]@{ SamAccountName = $u.Name; Enabled = $u.On; SID = [pscustomobject]@{ Value = $u.SID }; ObjectGUID = $u.ObjectGUID; DistinguishedName = $u.DistinguishedName; tokenGroups = @('S-1-5-32-544') } }
function Get-ADObject { param($LDAPFilter, $Identity, $Server, $Properties)
    if ($Server -eq 'gone') { throw 'Unable to contact the server.' }
    if ($Identity) { if ($dir["$Identity"]) { return $dir["$Identity"] }; throw "Cannot find an object with identity: '$Identity'" }
    $some = if ($LDAPFilter -like '*(objectGUID=*') {      # a list of accounts by number, written byte by byte
        [regex]::Matches($LDAPFilter, '\(objectGUID=((?:\\[0-9a-f]{2}){16})\)') | ForEach-Object { $dir[([guid] [byte[]] @($_.Groups[1].Value.Split('\') | Where-Object { $_ } | ForEach-Object { [Convert]::ToByte($_, 16) })).ToString()] }
    } elseif ($LDAPFilter -like '*userAccountControl*') { $wantOn = $LDAPFilter -like '*(!(userAccountControl*'; $dir.Values | Where-Object { $_.On -eq $wantOn } } else { $dir.Values }
    $some | ForEach-Object {
        $late = $Server -eq 'dc2' -and $_.Name -in $global:late      # a controller that hasn't copied the change of these yet
        [pscustomobject]@{ sAMAccountName = $_.Name; ObjectGUID = $_.ObjectGUID; pwdLastSet = $(if ($late) { 1 } else { $_.Set }); userAccountControl = $(if ($_.On -and -not $late) { 512 } else { 514 }); DistinguishedName = $_.DistinguishedName }
    }
}
function Get-Service { }      # this machine is not a domain controller
function Get-ADReplicationAttributeMetadata { param([Parameter(Position = 0)] $Object, $Server, $Properties) [pscustomobject]@{ LastOriginatingChangeTime = $(if ($Object -like 'CN=u3,*') { $saved.AddMinutes(5) } else { $saved.AddDays(-30) }) } }
function Disable-ADAccount { [CmdletBinding()] param([Parameter(ValueFromPipeline)] $Identity, $Server) begin { $global:orders++ } process { if ("$Identity" -in $global:refuse) { throw 'Insufficient access rights' }; $dir["$Identity"].On = $false } }
function Enable-ADAccount  { [CmdletBinding()] param([Parameter(ValueFromPipeline)] $Identity, $Server) begin { $global:orders++ } process { if ("$Identity" -in $global:refuse) { throw 'Insufficient access rights' }; $dir["$Identity"].On = $true } }

function Invoke-Copy([string] $Name, [hashtable] $Set) {      # the script as it stands on the page, with other settings
    $t = Get-Content (Join-Path $Folder $Name) -Raw; foreach ($k in $Set.Keys) { $t = [regex]::Replace($t, "(?m)^\`$$k +=.*`$", { "`$$k = $($Set[$k])" }) }
    $t = $t.Replace('$PSVersionTable.PSVersion.Major -gt 5', '$false').Replace('[Text.Encoding]::Default', '[Text.Encoding]::Latin1').Replace('.AddMinutes(2)', '.AddSeconds(1)')      # this runs on Linux too, and doesn't wait
    if ($Name -like 'ad-disable*') { $t = $t -replace '\[Security\.Principal\.WindowsIdentity\]::GetCurrent\(\)\.User\.Value', "'S-1-5-21-1-1'" }
    $global:orders = 0; $said = . ([scriptblock]::Create($t)) *>&1 | Out-String; $said
}
$on = { @($dir.Values | Where-Object On).Count }
1..449 | ForEach-Object { [pscustomobject]@{ Action = $(if ($_ -eq 7) { 'look' } else { 'disable' }); Name = "u$_"; Id = (id $_); Enabled = ($_ -ne 6); Saved = $saved.ToString('o') } } | Export-Csv accounts-before.csv
$off = @{ Run = '$true'; Keep = "'u1', 'u2'" }

$s = Invoke-Copy 'ad-disable-accounts.ps1' @{ Keep = "'u1', 'u2'" };            Test-That ($s -match 'Practice run. 446 accounts would be switched off, 0 are off already' -and (& $on) -eq 450 -and $s -match 'and 396 more') 'a practice run counts, and changes nothing' $s
$s = try { Invoke-Copy 'ad-disable-accounts.ps1' @{ Run = '$true'; Keep = "'u2'" } } catch { "$_" };  Test-That ($s -match "isn't in .Keep" -and (& $on) -eq 450) 'it refuses to switch off the account you are using' $s
$global:refuse = @((id 423))
$s = Invoke-Copy 'ad-disable-accounts.ps1' $off;                                Test-That ($s -match '445 accounts are off, 1 failed' -and $s -match 'u423 +FAILED: Insufficient' -and (& $on) -eq 5) 'one that refuses does not stop the others' $s
Test-That ($s -match 'dc1: 1 STILL ON: u423' -and $s -match 'gone: NO ANSWER') 'the check names it, and the controller that did not answer' $s
$global:refuse = @(); $s = Invoke-Copy 'ad-disable-accounts.ps1' $off;          Test-That ($s -match '446 accounts are off, 0 failed' -and $global:orders -eq 1 -and $s -match 'dc1: all of them are off') 'a second run does only what was left' "$s $global:orders"
$s = Invoke-Copy 'ad-disable-accounts.ps1' $off;                                Test-That ($s -match '446 accounts are off, 0 failed' -and $global:orders -eq 0) 'a third has nothing to do, and says that nothing failed' $s

$dir[(id 4)].Set = 0; $dir[(id 3)].Set = 0; $dir[(id 5)].Set = $saved.AddHours(1).ToFileTime()      # 3 and 4 have to choose a password. Only 3 was reset
Set-Content ring-1.txt 'u1', ' u3 ', 'u4', 'u5', 'u6', 'u8', 'nobody', '', 'u5'
$s = Invoke-Copy 'ad-enable-accounts.ps1' @{};                                   Test-That ($s -match 'Practice run. 7 names' -and (& $on) -eq 4) 'the way back: a practice run changes nothing' $s
Test-That ($s -match 'u1 +already on' -and $s -match 'u3 +would switch on' -and $s -match 'u4 +skipped: reset' -and $s -match 'u5 +would switch on' -and $s -match 'u6 +skipped: it was off' -and $s -match 'u8 +skipped: reset' -and $s -match 'nobody +skipped: no account has this name') 'and judges each name rightly' $s
$global:late = 'u5'
$s = Invoke-Copy 'ad-enable-accounts.ps1' @{ Run = '$true' };                    Test-That ($s -match '2 on' -and (& $on) -eq 6) 'the real run brings those two back' $s
Test-That ($s -match 'dc1: all of them are on' -and $s -match 'dc2: 1 NOT YET[^\r\n]*: u5\r?\n' -and $s -match 'gone: NO ANSWER') 'and names the controller that has not copied it yet' $s
$global:late = @(); $s = Invoke-Copy 'ad-enable-accounts.ps1' @{ Run = '$true' };  Test-That ($s -match '3 already on' -and $s -match 'dc2: all of them are on') 'asking again shows when it has' $s
Set-Content ring-1.txt (1..449 | ForEach-Object { "u$_" }); $global:refuse = @((id 300))
$s = Invoke-Copy 'ad-enable-accounts.ps1' @{ Run = '$true'; OldPasswordIsFine = '$true' };  Test-That ($s -match 'u300 +FAILED' -and $s -match '1 FAILED' -and $s -match '1 skipped' -and (& $on) -eq 448) 'everybody, except one that refuses and one that was off before' "$s $(& $on)"

# Lists that went through Excel or Notepad
$dir[(id 8)].Name = [string] [char] 0xFC + 'nal'; $u = $dir[(id 8)].Name; $dir[(id 9)].Name = '00123'
$dir[(id 8)].On = $false; $dir[(id 9)].On = $false; $global:refuse = @()
Import-Csv accounts-before.csv | ForEach-Object { if ($_.Id -eq (id 9)) { $_.Name = '123' }; $_ } | Export-Csv semi.csv -Delimiter ';' -UseQuotes AsNeeded
foreach ($how in 'utf8', 'utf8bom', 'latin1', 'unicode') {
    $dir[(id 8)].On = $false; Set-Content ring-1.txt $u, '00123' -Encoding $how
    $s = Invoke-Copy 'ad-enable-accounts.ps1' @{ Run = '$true'; OldPasswordIsFine = '$true'; File = "'.\semi.csv'" }
    Test-That ($s -match "$u +on" -and $s -match '00123 +(on|already on)') "a name with an accent, saved as $how, and a list that Excel saved with semicolons" $s
}
$s = Invoke-Copy 'ad-enable-accounts.ps1' @{ Names = "'u1', 'u5'" };             Test-That ($s -match 'Practice run. 2 names: 2 already on') 'names instead of a file' $s
$s = try { Invoke-Copy 'ad-enable-accounts.ps1' @{ Names = "'.\none.txt'" } } catch { "$_" };  Test-That ($s -match 'Cannot find path') 'a file that is not there stops it' $s
$s = Invoke-Copy 'ad-disable-accounts.ps1' @{ File = "'.\semi.csv'"; Keep = "'u1', 'u2'" };  Test-That ($s -match 'Practice run. 444 accounts would be switched off, 2 are off already') 'the cut reads the list from Excel too' $s
Pop-Location; Remove-Item $work -Recurse -Force
