& {
$Action = 'look'                   # 'look', 'remove' or 'undo'
$Who    = '<account>'              # for 'remove'. For more than one: 'anna', 'SERVER1$'. The name of a computer ends with $
$File   = '.\tied-removed.csv'     # what is removed gets saved here first. Keep it safe

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'remove', 'undo') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$fields = 'msDS-KeyCredentialLink', 'altSecurityIdentities'      # a key, and a certificate that was tied to the account by hand

function Get-Escaped([string] $Text) { $Text.Replace('\', '\5c').Replace('*', '\2a').Replace('(', '\28').Replace(')', '\29') }
function Get-Tied([string] $Filter) { Get-ADObject -LDAPFilter $Filter -Server $dc -Properties ($fields + 'sAMAccountName', 'primaryGroupID') }
function Get-Values($Object) { foreach ($f in $fields) { foreach ($v in $Object.$f) { [pscustomobject]@{ Account = $Object.sAMAccountName; Id = "$($Object.ObjectGUID)"; Field = $f; Value = "$v"; Saved = Get-Date -Format o } } } }

if ($Action -eq 'look') {
    # Who is an administrator, also through other groups? Windows marks them itself (adminCount), but up to an hour late
    $more = 'sAMAccountName', 'primaryGroupID', 'nTSecurityDescriptor'
    $high = @{}; $seen = @{}; $next = New-Object Collections.Queue
    Get-ADObject -LDAPFilter '(&(objectClass=user)(|(adminCount=1)(primaryGroupID=512)(primaryGroupID=516)(primaryGroupID=518)(primaryGroupID=519)(primaryGroupID=520)(primaryGroupID=521)))' -Server $dc -Properties $more | ForEach-Object { $high["$($_.ObjectGUID)"] = $_ }
    foreach ($number in @('S-1-5-32-544', 'S-1-5-32-548', 'S-1-5-32-549', 'S-1-5-32-550', 'S-1-5-32-551') + (512, 518, 519, 520, 526, 527 | ForEach-Object { "$($domain.DomainSID)-$_" })) { Get-ADObject -LDAPFilter "(objectSid=$number)" -Server $dc | ForEach-Object { $next.Enqueue($_.DistinguishedName) } }
    while ($next.Count) {
        $group = $next.Dequeue(); if ($seen[$group]) { continue }; $seen[$group] = $true
        foreach ($m in Get-ADObject -LDAPFilter "(memberOf=$(Get-Escaped $group))" -Server $dc -Properties $more) { if ($m.ObjectClass -eq 'group') { $next.Enqueue($m.DistinguishedName) } else { $high["$($m.ObjectGUID)"] = $m } }
    }

    $all  = @(Get-Tied "(|($($fields[0])=*)($($fields[1])=*))")
    $list = @($all | ForEach-Object {
        $rank, $kind = if ($_.primaryGroupID -in 516, 521) { 2, 'domain controller' } elseif ($high["$($_.ObjectGUID)"]) { 1, 'administrator, now or before' } else { 3, $_.ObjectClass }
        [pscustomobject]@{ Rank = $rank; Account = $_.sAMAccountName; Kind = $kind; Keys = @($_.($fields[0])).Count; Certificates = @($_.($fields[1])).Count; Path = $_.DistinguishedName }
    } | Sort-Object Rank, Kind, Account)
    if ($list) {
        $list | Select-Object -First 50 | Format-Table Account, Kind, Keys, Certificates, @{ n = 'LastChange'; e = { (Get-ADReplicationAttributeMetadata $_.Path -Server $dc -Properties $fields -ShowAllLinkedValues | Sort-Object LastOriginatingChangeTime | Select-Object -Last 1).LastOriginatingChangeTime } } -AutoSize
        if ($list.Count -gt 50) { "... and $($list.Count - 50) more" }
        $log = ".\tied-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"
        $all | ForEach-Object { Get-Values $_ } | Export-Csv $log -NoTypeInformation -Encoding UTF8
        "$($list.Count) accounts have a key or a certificate of their own. All of them are in $((Get-Item -LiteralPath $log).FullName)"
    } else { 'No account has a key or a certificate of its own.' }

    # A field that somebody blocked from being read looks empty, so look at the rights on administrators and domain controllers too
    $about = '00000000-0000-0000-0000-000000000000', '5b47d60f-6090-40b2-9f37-2a4de88f3063', '00fbf30c-91fe-11d1-aebc-0000f80367c1', 'e48d0154-bcf8-11d1-8702-00c04fb96050'      # everything, the two fields, and the set of fields that one of them is in
    $shut  = @($high.Values | Where-Object {
        -not $_.nTSecurityDescriptor -or ($_.nTSecurityDescriptor.Access | Where-Object { "$($_.AccessControlType)" -eq 'Deny' -and ([int] $_.ActiveDirectoryRights -band 16) -and "$($_.ObjectType)" -in $about })
    } | Sort-Object sAMAccountName)
    if ($shut) { "NOTE: somebody blocked these fields from being read for: $(($shut.sAMAccountName | Select-Object -First 10) -join ', '). The list can't show what is in them. 'remove' empties them all the same." }
    return
}

$want = @{}      # what every controller has to have in the end
if ($Action -eq 'remove') {
    $todo = @(foreach ($name in $Who) {
        $o = Get-Tied "(sAMAccountName=$(Get-Escaped $name))"
        if (-not $o) { throw "There is no account called $name, so nothing was changed." }
        $o; $want["$($o.ObjectGUID)"] = ''
    })
    $was = @($todo | ForEach-Object { Get-Values $_ })
    if ($was) {
        if (Test-Path $File) { throw "$File exists already. Move it away first, so that it isn't overwritten." }
        $was | Export-Csv $File -NoTypeInformation -Encoding UTF8
        "$($was.Count) keys and certificates saved to $((Get-Item -LiteralPath $File).FullName)"
    } else { 'These fields look empty. They are emptied all the same, in case somebody hides what is in them.' }
    foreach ($o in $todo) { try { Set-ADObject $o.ObjectGUID -Clear $fields -Server $dc } catch { "FAILED for $($o.sAMAccountName), so look at this account by hand: $($_.Exception.Message)" } }      # one of them must not stop the others
}
if ($Action -eq 'undo') {
    $comma = if ("$(Get-Content $File -TotalCount 1)" -match '^"?Account"?;') { ';' } else { ',' }      # Excel saves with semicolons in many countries
    $saved = @(Import-Csv $File -Delimiter $comma | Where-Object { $_.Id })
    if (-not $saved) { throw "$File is empty, or Excel saved it in a form that I can't read. Nothing was changed." }
    $todo = @(foreach ($one in $saved | Group-Object Id) {
        $o = Get-Tied "(objectGUID=\$((([guid] $one.Name).ToByteArray() | ForEach-Object { $_.ToString('x2') }) -join '\'))"
        if (-not $o) { Write-Warning "$($one.Group[0].Account) is gone, so there is nothing to put back."; continue }
        $has = @(Get-Values $o | ForEach-Object { $_.Value }); $new = @($one.Group | Where-Object { $_.Value -notin $has })
        foreach ($f in $fields) { $add = @($new | Where-Object { $_.Field -eq $f } | ForEach-Object { $_.Value }); if ($add) { try { Set-ADObject $o.ObjectGUID -Add @{ $f = $add } -Server $dc } catch { Write-Warning "FAILED for $($one.Group[0].Account): $($_.Exception.Message)" } } }
        $o; $want["$($o.ObjectGUID)"] = (@($has) + @($new | ForEach-Object { $_.Value }) | Sort-Object) -join '|'
    })
}

# Bring every controller up to date now, and ask each one
function Get-Late([string] $Server) { foreach ($o in $todo) { if ((@(Get-Values (Get-ADObject $o.ObjectGUID -Server $Server -Properties ($fields + 'sAMAccountName')) | ForEach-Object { $_.Value } | Sort-Object) -join '|') -ne $want["$($o.ObjectGUID)"]) { $o } } }
foreach ($c in Get-ADDomainController -Filter * -Server $dc | ForEach-Object { $_.HostName }) {
    $said = try {
        $until = (Get-Date).AddMinutes(1)
        while ($late = @(Get-Late $c)) {
            if ((Get-Date) -gt $until) { break }
            foreach ($o in $late) { try { Sync-ADObject -Object $o.DistinguishedName -Source $dc -Destination $c } catch { } }      # what counts is what it answers
            if (@(Get-Late $c)) { Start-Sleep 3 }
        }
        if ($late) { "NOT YET for $($late.sAMAccountName -join ', '). Run this again in a few minutes" } elseif ($Action -eq 'remove') { 'removed' } else { 'back again' }
    } catch { "NO ANSWER. $($_.Exception.Message)" }
    "${c}: $said"
}
}
