& {
$Action = 'look'                          # 'look', 'cut' or 'undo'
$Keep   = 'ir-host'                       # your local account on this host. Sign in with it once before you cut
$File   = '.\host-admins-before.csv'      # who was in the groups. The undo needs it

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
if ($Action -notin 'look', 'cut', 'undo') { throw "There is no action called '$Action'." }
if ((Get-CimInstance Win32_ComputerSystem).DomainRole -ge 4) { throw 'This is a domain controller. It has no accounts of its own, so this is not for it.' }
$own = "$((Get-LocalUser | Where-Object { "$($_.SID)" -like '*-500' }).SID.AccountDomainSid)-"     # accounts of this machine have numbers that begin with this
function Get-Group([string] $Sid) { [ADSI] "WinNT://$env:COMPUTERNAME/$((Get-LocalGroup -SID $Sid).Name),group" }
function Get-Members { foreach ($g in 'S-1-5-32-544', 'S-1-5-32-578') {                            # Administrators and Hyper-V Administrators, by number
    foreach ($m in (Get-Group $g).psbase.Invoke('Members')) {
        $sid = New-Object Security.Principal.SecurityIdentifier ([byte[]] $m.GetType().InvokeMember('objectSid', 'GetProperty', $null, $m, $null)), 0
        $who = try { $sid.Translate([Security.Principal.NTAccount]).Value } catch { '(name not found)' }
        [pscustomobject]@{ Group = (Get-LocalGroup -SID $g).Name; Name = $who; From = $(if ("$sid".StartsWith($own)) { 'this host' } elseif ("$sid" -match '^S-1-(5-21|12-1)-') { 'OUTSIDE' } else { 'Windows' }); GroupSid = $g; Sid = "$sid" }
    }
} }

$now = @(Get-Members)
if ($Action -eq 'cut') {
    $me = Get-LocalUser $Keep
    if (-not $me.Enabled) { throw "$Keep is switched off." }
    if (-not ($now | Where-Object { $_.GroupSid -eq 'S-1-5-32-544' -and $_.Sid -eq "$($me.SID)" })) { throw "$Keep isn't an administrator of this host." }
    if (-not $me.LastLogon) { throw "Nobody has signed in as $Keep yet. Do that once in a second window, so that you know the way back works." }
    $out = @($now | Where-Object { $_.From -eq 'OUTSIDE' })
    if ($out) {
        if (Test-Path $File) { throw "$File exists already. It is your way back, so move it away first." }
        $out | Export-Csv $File -NoTypeInformation -Encoding UTF8
        foreach ($o in $out) { (Get-Group $o.GroupSid).Remove("WinNT://$($o.Sid)") }
    }
}
if ($Action -eq 'undo') { foreach ($o in Import-Csv $File) { if (-not ($now | Where-Object { $_.GroupSid -eq $o.GroupSid -and $_.Sid -eq $o.Sid })) { try { (Get-Group $o.GroupSid).Add("WinNT://$($o.Sid)") } catch { "$($o.Name) not put back: $($_.Exception.Message)" } } } }
$now = @(Get-Members)
$now | Format-Table Group, From, Name, Sid -AutoSize
"$(@($now | Where-Object { $_.From -eq 'OUTSIDE' }).Count) from outside this host."
}
