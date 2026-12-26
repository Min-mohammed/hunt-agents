& {
$Run   = $false                          # $false shows what would come back. $true switches the accounts on
$File  = '.\accounts-before.csv'         # the list you saved before the cut
$Names = '.\ring-1.txt'                  # who comes back now: a file with one account name per line, or the names: 'adm.dana', 'adm.kim'
$OldPasswordIsFine = $false              # $true skips the check that the password has changed since the cut

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$comma  = if ("$(Get-Content $File -TotalCount 1)" -match '^"?Action"?;') { ';' } else { ',' }      # Excel saves with semicolons in many countries
$rows   = @{}; foreach ($row in Import-Csv $File -Delimiter $comma) { $rows[$row.Id] = $row }
if ("$Names" -match '\\|\.(txt|csv)$') {
    $path = (Resolve-Path "$Names").ProviderPath
    $text = [IO.File]::ReadAllText($path)                                                            # new versions of Notepad save as UTF-8
    if ($text.Contains([string] [char] 0xFFFD)) { $text = [IO.File]::ReadAllText($path, [Text.Encoding]::Default) }      # older ones don't
    $Names = $text -split '\r?\n'
}
$known  = @{}; Get-ADObject -LDAPFilter '(&(objectClass=user)(!(objectCategory=computer)))' -Server $dc -Properties sAMAccountName, userAccountControl, pwdLastSet | ForEach-Object { $known[$_.sAMAccountName] = $_ }

$fast = try { [DirectoryServices.ActiveDirectory.DomainController]::GetDomainController((New-Object DirectoryServices.ActiveDirectory.DirectoryContext 'DirectoryServer', $dc)) } catch { }
function Get-PasswordDate($User) {
    if ($User.pwdLastSet) { return [DateTime]::FromFileTime($User.pwdLastSet) }
    # Empty for somebody who has to choose a new one at the next sign-in, so ask when the password itself was changed
    try { $fast.GetReplicationMetadata($User.DistinguishedName)['unicodePwd'].LastOriginatingChangeTime }      # the same answer as the command below, 15 times as fast
    catch { (Get-ADReplicationAttributeMetadata $User.DistinguishedName -Server $dc -Properties unicodePwd).LastOriginatingChangeTime }
}
$list = @(foreach ($name in $Names | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Sort-Object -Unique) {
    $user = $known[$name]; $row = if ($user) { $rows["$($user.ObjectGUID)"] }
    $result = try {
        if (-not $user) { 'skipped: no account has this name' }
        elseif (-not $row) { "skipped: it isn't in $File" }
        elseif ($row.Enabled -ne 'True') { 'skipped: it was off before the cut' }
        elseif (-not ($user.userAccountControl -band 2)) { 'already on' }
        elseif (-not $OldPasswordIsFine -and (Get-PasswordDate $user) -lt [DateTime] $row.Saved) { 'skipped: reset its password first' }
        else { 'would switch on' }
    } catch { "FAILED: $($_.Exception.Message)" }
    [pscustomobject]@{ Name = $name; Result = $result; Id = "$($user.ObjectGUID)" }
})

if ($Run) {
    $go = @($list | Where-Object { $_.Result -eq 'would switch on' })
    for ($i = 0; $i -lt $go.Count; $i += 200) {      # 200 with one command, because one command for each would take hours in a big company
        $part = @($go[$i..[Math]::Min($i + 199, $go.Count - 1)])
        Write-Progress 'Switching accounts on' "$i of $($go.Count)" -PercentComplete (100 * $i / $go.Count)
        try { $part | ForEach-Object { [guid] $_.Id } | Enable-ADAccount -Server $dc; $part | ForEach-Object { $_.Result = 'on' } }
        catch { foreach ($a in $part) { try { Enable-ADAccount -Identity $a.Id -Server $dc; $a.Result = 'on' } catch { $a.Result = "FAILED: $($_.Exception.Message)" } } }      # one of them can't be changed, so these go one by one
    }
}
$list | Where-Object { $list.Count -le 50 -or $_.Result -notin 'on', 'already on', 'would switch on' } | Select-Object -First 50 | ForEach-Object { '{0,-24} {1}' -f $_.Name, $_.Result }
"`n$(if (-not $Run) { 'Practice run. ' })$($list.Count) names: $(($list | Group-Object { $_.Result.Split(':')[0] } | ForEach-Object { "$($_.Count) $($_.Name)" }) -join ', ')"
$back = @($list | Where-Object { $_.Result -in 'on', 'already on' })
if (-not $Run -or -not $back) { return }

# Copy the change to every controller now, then ask each one. Until it has the change, these people can't sign in there
Write-Progress 'Telling the other controllers' 'This can take a few minutes in a big company'
if (Get-Command repadmin -ErrorAction SilentlyContinue) { repadmin /syncall $dc $domain.DistinguishedName /d /e /P /q | Out-Null } else { 'This machine has no repadmin, so the controllers copy the change in their own time.' }
function Get-State([string] $Server) {      # is the account on there, and since when does its password count?
    $state = @{}
    for ($i = 0; $i -lt $back.Count; $i += 200) {
        $ids = foreach ($a in $back[$i..[Math]::Min($i + 199, $back.Count - 1)]) { '(objectGUID=' + -join (([guid] $a.Id).ToByteArray() | ForEach-Object { '\{0:x2}' -f $_ }) + ')' }
        Get-ADObject -LDAPFilter "(|$(-join $ids))" -Server $Server -Properties userAccountControl, pwdLastSet | ForEach-Object { $state["$($_.ObjectGUID)"] = "$($_.userAccountControl -band 2) $($_.pwdLastSet)" }
    }
    $state
}
$want  = Get-State $dc
$until = (Get-Date).AddMinutes(2)      # most controllers copy the change within seconds
foreach ($c in (Get-ADDomainController -Filter * -Server $dc).HostName) {
    try {
        do {
            $has  = Get-State $c
            $late = @($back | Where-Object { $has[$_.Id] -ne $want[$_.Id] })
        } until (-not $late -or (Get-Date) -gt $until -or (Start-Sleep 3))
        if ($late) { "${c}: $($late.Count) NOT YET. Run this again in a few minutes: $(($late.Name | Select-Object -First 10) -join ', ')" } else { "${c}: all of them are on" }
    } catch { "${c}: NO ANSWER, so check it by hand. $($_.Exception.Message)" }
}
}
