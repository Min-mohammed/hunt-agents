& {
$Action = 'look'                       # 'look', 'off' or 'on'
$File   = '.\cloud-link-before.csv'    # what was on before. 'on' only brings back what is in here

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'off', 'on') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$names  = 'MSOL_*', 'AAD_*', 'ADSyncMSA*', 'provAgentgMSA*', 'pGMSA_*', 'AZUREADSSOACC$'
$find   = '(&(objectClass=user)(|' + -join ($names | ForEach-Object { "(sAMAccountName=$_)" }) + '(description=*Azure Active Directory Connect*)(description=*Microsoft Entra Connect*)))'
$links  = @(Get-ADObject -LDAPFilter $find -Server $dc -Properties sAMAccountName, userAccountControl, description, pwdLastSet | ForEach-Object {
    [pscustomobject]@{ Name = $_.sAMAccountName; On = -not ($_.userAccountControl -band 2); PasswordSet = [DateTime]::FromFileTime($_.pwdLastSet); Description = $_.description; Id = "$($_.ObjectGUID)" }
})
if (-not $links) { 'No sync or single sign-on account was found under the usual names. An account with a name of its own shows up in the list of administrators as "can copy all passwords".'; return }

$change = @(); $failed = @()
if ($Action -eq 'off') {
    if (Test-Path $File) { throw "$File exists already. Move it away first, so that it isn't overwritten." }
    $links | Export-Csv $File -NoTypeInformation -Encoding UTF8
    $change = $links
    foreach ($a in $change | Where-Object On) { try { Disable-ADAccount -Identity $a.Id -Server $dc } catch { $failed += "$($a.Name): $($_.Exception.Message)" } }      # one of them must not stop the others
}
if ($Action -eq 'on') {
    $comma  = if ("$(Get-Content $File -TotalCount 1)" -match '^"?Name"?;') { ';' } else { ',' }      # Excel saves with semicolons in many countries
    $change = @(Import-Csv $File -Delimiter $comma | Where-Object On -eq 'True')
    if (-not $change) { throw "No account in $File was on, or Excel saved the list in a form that I can't read. Nothing was changed." }
    foreach ($a in $change) { try { Enable-ADAccount -Identity $a.Id -Server $dc } catch { $failed += "$($a.Name): $($_.Exception.Message)" } }
}
if ($failed) { "FAILED, so do these by hand: $($failed -join ' | ')" }
$links | ForEach-Object { [pscustomobject]@{ Name = $_.Name; Now = $(if ((Get-ADObject -Identity $_.Id -Server $dc -Properties userAccountControl).userAccountControl -band 2) { 'off' } else { 'on' }); PasswordSet = $_.PasswordSet; Description = $_.Description } } | Format-List
if (-not $change) { return }

# Copy the change to every controller now, then ask each one. For 'off', a controller that didn't get it is told directly
Write-Progress 'Telling the other controllers' 'This can take a few minutes in a big company'
if (Get-Command repadmin -ErrorAction SilentlyContinue) { repadmin /syncall $dc $domain.DistinguishedName /d /e /P /q | Out-Null } else { 'This machine has no repadmin, so the controllers copy the change in their own time.' }
function Get-Late([string] $Server) { $change | Where-Object { [bool] ((Get-ADObject -Identity $_.Id -Server $Server -Properties userAccountControl).userAccountControl -band 2) -ne ($Action -eq 'off') } }
$until = (Get-Date).AddMinutes(2)
foreach ($c in Get-ADDomainController -Filter * -Server $dc) {
    try {
        if ($Action -eq 'off' -and -not $c.IsReadOnly) { Get-Late $c.HostName | ForEach-Object { try { Disable-ADAccount -Identity $_.Id -Server $c.HostName } catch { } } }      # the line below names whoever is still on
        do { $late = @(Get-Late $c.HostName) } until (-not $late -or (Get-Date) -gt $until -or (Start-Sleep 3))
        "$($c.HostName): $(if ($late) { "NOT YET. Look again in a few minutes: $($late.Name -join ', ')" } else { "all of them are $Action" })"
    } catch { "$($c.HostName): NO ANSWER, so check it by hand. $($_.Exception.Message)" }
}
}
