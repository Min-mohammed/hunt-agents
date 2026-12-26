& {
$Run  = $false                                 # $false shows who would be switched off. $true does it
$Keep = 'ir-admin', 'ir-glass'   # stay on: the account you're using, and one emergency administrator
$File = '.\accounts-before.csv'                # the list you saved

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator

# Checks against locking yourself out. If one fails, nothing has been changed
$comma = if ("$(Get-Content $File -TotalCount 1)" -match '^"?Action"?;') { ';' } else { ',' }      # Excel saves with semicolons in many countries
$rows = @(Import-Csv $File -Delimiter $comma)
$stay = @(foreach ($name in $Keep) { $path = (Get-ADUser -Identity $name -Server $dc).DistinguishedName; Get-ADUser -LDAPFilter '(objectClass=user)' -SearchBase $path -SearchScope Base -Server $dc -Properties tokenGroups })
$me   = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
if ($me.StartsWith("$($domain.DomainSID.Value)-") -and $me -notin @($stay | ForEach-Object { $_.SID.Value })) { throw "You are signed in as $env:USERNAME, and that account isn't in `$Keep." }
if (-not ($stay | Where-Object { $_.Enabled -and 'S-1-5-32-544' -in @($_.tokenGroups | ForEach-Object { "$_" }) })) { throw 'No account in $Keep is an administrator that is switched on, so nobody could undo this.' }
$safe = @($stay | ForEach-Object { "$($_.ObjectGUID)" })
$todo = @($rows | Where-Object { $_.Action -eq 'disable' -and $_.Id -notin $safe })
if (-not $todo) { throw "Nothing in $File is marked 'disable'." }

function Get-On([string] $Server) {      # every account that is switched on there
    $on = New-Object 'Collections.Generic.HashSet[string]'
    Get-ADObject -LDAPFilter '(&(objectClass=user)(!(objectCategory=computer))(!(userAccountControl:1.2.840.113556.1.4.803:=2)))' -Server $Server | ForEach-Object { [void] $on.Add("$($_.ObjectGUID)") }
    , $on
}
function Set-Off($Accounts, [string] $Server) {      # 200 with one command, because one command for each would take hours in a big company
    for ($i = 0; $i -lt $Accounts.Count; $i += 200) {
        $part = @($Accounts[$i..[Math]::Min($i + 199, $Accounts.Count - 1)]); $why = @{}
        Write-Progress "Switching accounts off on $Server" "$i of $($Accounts.Count)" -PercentComplete (100 * $i / $Accounts.Count)
        try { $part | ForEach-Object { [guid] $_.Id } | Disable-ADAccount -Server $Server }
        catch { foreach ($a in $part) { try { Disable-ADAccount -Identity $a.Id -Server $Server } catch { $why[$a.Id] = "FAILED: $($_.Exception.Message)" } } }      # one of them can't be changed, so these go one by one
        foreach ($a in $part) { [pscustomobject]@{ Time = Get-Date -Format o; Name = $a.Name; Id = $a.Id; Result = $(if ($why[$a.Id]) { $why[$a.Id] } else { 'off' }) } }
    }
}
$on  = Get-On $dc
$now = @($todo | Where-Object { $on.Contains($_.Id) })
if (-not $Run) {
    $now | Select-Object -First 50 | ForEach-Object { '{0,-24} would be switched off' -f $_.Name }
    if ($now.Count -gt 50) { "... and $($now.Count - 50) more" }
    "`nPractice run. $($now.Count) accounts would be switched off, $($todo.Count - $now.Count) are off already. These stay on: $($stay.SamAccountName -join ', ')"
    return
}
$log = ".\accounts-off-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"
Set-Off $now $dc | Tee-Object -Variable done | Export-Csv $log -NoTypeInformation -Encoding UTF8
$bad = @($done | Where-Object { $_ -and $_.Result -ne 'off' })
$bad | Select-Object -First 50 | ForEach-Object { '{0,-24} {1}' -f $_.Name, $_.Result }
"$($todo.Count - $bad.Count) accounts are off, $($bad.Count) failed. Log: $log"

# Copy the change to every controller now, then ask each one. A controller that didn't get it is told directly.
# If that would be many accounts, it gets up to two minutes to copy them first, because each order would travel to all the others again
Write-Progress 'Telling the other controllers' 'This can take a few minutes in a big company'
if (Get-Command repadmin -ErrorAction SilentlyContinue) { repadmin /syncall $dc $domain.DistinguishedName /d /e /P /q | Out-Null } else { 'This machine has no repadmin, so the controllers copy the change in their own time.' }
$until = (Get-Date).AddMinutes(2)
foreach ($c in Get-ADDomainController -Filter * -Server $dc) {
    try {
        $told = $false
        while ($true) {
            $on   = Get-On $c.HostName
            $left = @($todo | Where-Object { $on.Contains($_.Id) })
            $wait = (Get-Date) -lt $until
            if (-not $left -or $told -or ($c.IsReadOnly -and -not $wait)) { break }
            if ($c.IsReadOnly -or ($left.Count -gt 500 -and $wait)) { Start-Sleep 3 } else { [void] (Set-Off $left $c.HostName); $told = $true }
        }
        if ($left) { "$($c.HostName): $($left.Count) STILL ON$(if ($c.IsReadOnly) { '. It is read-only and follows when it has copied the change' }): $(($left.Name | Select-Object -First 10) -join ', ')" } else { "$($c.HostName): all of them are off" }
    } catch { "$($c.HostName): NO ANSWER, so check it by hand. $($_.Exception.Message)" }
}
}
