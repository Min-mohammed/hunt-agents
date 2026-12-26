& {
# Tries one account's password on every domain controller, again and again. Start it before the cut. Changes nothing.
$Login   = Get-Credential -Message 'A test account that you will cut together with the real ones'
$Minutes = 60
$Every   = 30     # seconds between two rounds

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.DirectoryServices.Protocols
$domain = [DirectoryServices.ActiveDirectory.Domain]::GetCurrentDomain()
$dcs    = @($domain.DomainControllers | ForEach-Object { $_.Name } | Sort-Object)
$who    = $Login.GetNetworkCredential()
if (-not $who.Domain) { $who.Domain = $domain.Name }
$why    = @{ '52e' = 'wrong password'; '533' = 'account is off'; '532' = 'password has run out'; '773' = 'password has to be changed'; '775' = 'LOCKED OUT, which proves nothing'; '701' = 'account has run out' }

function Test-SignIn($Server, $How, $As) {
    $id = New-Object DirectoryServices.Protocols.LdapDirectoryIdentifier $Server
    $c  = if ($As) { New-Object DirectoryServices.Protocols.LdapConnection -ArgumentList $id, $As, $How } else { New-Object DirectoryServices.Protocols.LdapConnection -ArgumentList $id, $null, $How }
    $c.SessionOptions.ProtocolVersion = 3; $c.SessionOptions.Signing = $true; $c.SessionOptions.Sealing = $true; $c.Timeout = [TimeSpan]::FromSeconds(15)
    try { $c.Bind(); 'allowed' }
    catch {
        $e = $_.Exception; while ($e -and $e -isnot [DirectoryServices.Protocols.LdapException]) { $e = $e.InnerException }
        if (-not $e) { return "unclear: $($_.Exception.Message)" }
        $code = if ("$($e.ServerErrorMessage)" -match 'data (\w+)') { $Matches[1] }
        if ($e.ErrorCode -in 81, 85) { 'no answer' }
        elseif ($code -eq '775') { $why[$code] }
        elseif ($code -and $why[$code]) { "refused, $($why[$code])" }
        # Kerberos gives no reason. If it works for you on the same controller, then it's this account that is refused
        elseif ($How -eq 'Kerberos' -and $e.ErrorCode -in 49, 82 -and (Test-SignIn $Server $How) -eq 'allowed') { 'refused' }
        else { "unclear: $($e.ErrorCode) $($e.Message)" }
    } finally { $c.Dispose() }
}
function Test-All {
    $round = @(foreach ($d in $dcs) { [pscustomobject]@{ Way = "NTLM, $d"; Answer = Test-SignIn $d 'Ntlm' $who } })
    # Windows picks the controller that gives out tickets, so trying Kerberos on each of them would say nothing more
    $answer = Test-SignIn $dcs[0] 'Kerberos' $who
    if ($answer -like 'refused*' -and @($round.Answer -like 'LOCKED OUT*')) { $answer = $why['775'] }
    $round + [pscustomobject]@{ Way = 'Kerberos'; Answer = $answer }
}

$first = @(Test-All); $first | ForEach-Object { '{0:HH:mm:ss}  {1,-40} {2}' -f (Get-Date), $_.Way, $_.Answer }
if ('allowed' -notin $first.Answer) { throw "Nothing lets this account in now. If you haven't cut yet, check the password. A refusal proves nothing if it was refused before." }
'Now make the cut, and watch this window.'
$last = @{}; $since = @{}; $now = Get-Date
foreach ($r in $first) { if ($r.Answer -eq 'allowed') { $last[$r.Way] = $now } elseif ($r.Answer -like 'refused*') { $since[$r.Way] = $now } }
$end = (Get-Date).AddMinutes($Minutes)
while ((Get-Date) -lt $end) {
    Start-Sleep -Seconds $Every
    foreach ($r in Test-All) {
        $now = Get-Date; '{0:HH:mm:ss}  {1,-40} {2}' -f $now, $r.Way, $(if ($r.Answer -eq 'allowed') { 'STILL ALLOWED' } else { $r.Answer })
        if ($r.Answer -eq 'allowed') { $last[$r.Way] = $now }
        if ($r.Answer -notlike 'refused*') { $since.Remove($r.Way) } elseif (-not $since[$r.Way]) { $since[$r.Way] = $now }
    }
}
''
foreach ($w in $first.Way) {
    if (-not $since[$w])    { '{0,-40} NOT PROVEN' -f $w }
    elseif (-not $last[$w]) { '{0,-40} never let it in, so this says nothing about your cut' -f $w }
    else                    { '{0,-40} allowed for the last time at {1:HH:mm:ss}, refused since {2:HH:mm:ss}' -f $w, $last[$w], $since[$w] }
}
if (@($first.Way | Where-Object { -not $since[$_] })) { throw 'NOT PROVEN. At least one way in was not refused at the end, or gave no clear answer.' }
'Every way in that worked before is refused now.'
}
