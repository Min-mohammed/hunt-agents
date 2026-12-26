& {
$Action = 'look'      # 'look', 'stop' or 'start'

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'stop', 'start') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory
$work = {
    param($Action)
    $everyone = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value
    foreach ($share in 'SYSVOL', 'NETLOGON') {
        if (-not (Get-SmbShare -Name $share -ErrorAction SilentlyContinue)) { continue }
        if ($Action -eq 'stop')  { Block-SmbShareAccess   -Name $share -AccountName $everyone -Force | Out-Null }
        if ($Action -eq 'start') { Unblock-SmbShareAccess -Name $share -AccountName $everyone -Force | Out-Null }
        $deny = Get-SmbShareAccess -Name $share | Where-Object { "$($_.AccessControlType)" -eq 'Deny' }
        "$env:COMPUTERNAME ${share}: $(if ($deny) { 'closed, nobody gets policies from here' } else { 'open' })"
    }
}
$here, $others = @(Get-ADDomainController -Filter * | ForEach-Object { $_.HostName }).Where({ $_ -like "$env:COMPUTERNAME.*" }, 'Split')
$far = @()
if ($here)   { try { & $work $Action } catch { "${env:COMPUTERNAME}: FAILED, do this one by hand. $($_.Exception.Message)" } }
if ($others) { Invoke-Command -ComputerName $others -ScriptBlock $work -ArgumentList $Action -ThrottleLimit 100 -ErrorAction SilentlyContinue -ErrorVariable far }
foreach ($p in $far) { "$(if ($p.OriginInfo.PSComputerName) { $p.OriginInfo.PSComputerName } else { $p.TargetObject }): FAILED, do this one by hand. $($p.Exception.Message)" }
}
