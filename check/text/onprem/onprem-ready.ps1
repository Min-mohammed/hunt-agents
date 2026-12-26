& {
# Will the on-premises scripts work from this machine, with this account? Changes nothing.
$ErrorActionPreference = 'Stop'
if ("$($ExecutionContext.SessionState.LanguageMode)" -ne 'FullLanguage') { throw 'This machine only runs PowerShell that your company has approved (constrained language mode). Have these scripts approved, or use a machine where they are.' }
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
function Show([bool] $Good, [string] $Yes, [string] $No) { if ($Good) { "ok   $Yes" } else { "NO   $No" } }

$who   = [Security.Principal.WindowsIdentity]::GetCurrent()
$high  = ([Security.Principal.WindowsPrincipal] $who).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$on    = [bool] (Get-Service NTDS -ErrorAction SilentlyContinue)      # is this a domain controller?
$tools = @(Get-Module -ListAvailable ActiveDirectory, GroupPolicy | ForEach-Object { $_.Name } | Select-Object -Unique)
Show ($high -or -not $on) $(if ($high) { 'this window has administrator rights' } else { 'this window has no administrator rights. Away from a domain controller that is enough' }) 'this window has no administrator rights. On a domain controller, open PowerShell as administrator'
Show ('ActiveDirectory' -in $tools) 'the Active Directory tools are here' 'the Active Directory tools are missing, and almost every script needs them'
Show ('GroupPolicy' -in $tools) 'the Group Policy tools are here' 'the Group Policy tools are missing. D9 needs them, and two single commands on D5'
Show ([bool] (Get-Command repadmin -ErrorAction SilentlyContinue)) 'repadmin is here, so a change goes to the other controllers at once' 'repadmin is missing. A change goes to the other controllers in their own time'
if ('ActiveDirectory' -notin $tools) { return }

Import-Module ActiveDirectory -WarningAction SilentlyContinue
try { $domain = Get-ADDomain } catch { Show $false '' "no domain controller answers. Use a machine that belongs to the domain and is on its network. $($_.Exception.Message)"; return }
$dc     = $domain.PDCEmulator
$forest = Get-ADForest -Server $dc
$first  = (Get-ADDomain $forest.RootDomain -Server $forest.RootDomain).DomainSID.Value
$groups = @(foreach ($d in $forest.Domains) {      # your account can come from another domain of the forest
    try {
        $user = Get-ADObject -LDAPFilter "(objectSid=$($who.User.Value))" -Server $d
        if ($user) { (Get-ADObject -LDAPFilter '(objectClass=*)' -SearchBase $user.DistinguishedName -SearchScope Base -Server $d -Properties tokenGroups).tokenGroups | ForEach-Object { "$_" }; break }
    } catch { }      # a domain that doesn't answer shows up below
})
Show ("$($domain.DomainSID)-512" -in $groups -or "$first-519" -in $groups) "$($who.Name) may change everything in $($domain.DNSRoot)" "$($who.Name) is neither a domain administrator of $($domain.DNSRoot) nor an enterprise administrator, so nothing can be changed there"
$many = @($forest.Domains).Count -gt 1
if ($many -or "$first-519" -in $groups) { Show ("$first-519" -in $groups) 'and is an enterprise administrator' "$($who.Name) isn't an enterprise administrator. Refusing certificates in every domain of this forest (D6) needs one" }
if ($many) { "     This forest has $(@($forest.Domains).Count) domains, and most scripts work on one of them at a time: $($forest.Domains -join ', ')" }

"`nWhat each domain controller of $($domain.DNSRoot) answers to. The main one is $dc"
$rows = @(foreach ($c in Get-ADDomainController -Filter * -Server $dc) {
    $h = $c.HostName; Write-Progress 'Asking the controllers' $h
    $copy = try { @(Get-ADReplicationPartnerMetadata -Target $h -Partition $domain.DistinguishedName) } catch { $null }
    [pscustomobject]@{
        Controller = $h
        Directory  = $(try { [void] (Get-ADObject $domain.DistinguishedName -Server $h); 'ok' } catch { 'NO' })
        Commands   = $(if ($h -like "$env:COMPUTERNAME.*") { 'here' } else { try { [void] (Invoke-Command -ComputerName $h -ScriptBlock { 1 }); 'ok' } catch { 'NO' } })
        Policies   = $(if (Test-Path "\\$h\SYSVOL\$($domain.DNSRoot)\Policies" -ErrorAction SilentlyContinue) { 'ok' } else { 'NO' })
        Copies     = $(if ($null -eq $copy) { 'NO' } elseif (-not $copy) { 'has no partner' } elseif ($bad = @($copy | Where-Object { $_.ConsecutiveReplicationFailures })) { "FAILS from $($bad.Count) of $($copy.Count)" } else { 'ok' })
        ReadOnly   = $c.IsReadOnly
    }
})
($rows | Format-Table -AutoSize | Out-String).Trim()
$hand = @($rows | Where-Object { 'NO' -in $_.Directory, $_.Commands, $_.Policies, $_.Copies -or $_.Copies -like 'FAILS*' })
if ($hand) { "`n$($hand.Count) of $($rows.Count) controllers need a look before you need the scripts: $($hand.Controller -join ', ')" } else { "`nAll $($rows.Count) controllers answer to everything." }
if ($hand | Where-Object Commands -eq 'NO') { 'Without "Commands", the scripts of D5 and D6 skip that controller and say so. Those steps have to be done at its own screen.' }
}
