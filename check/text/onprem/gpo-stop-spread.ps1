& {
$Action = 'look'                                       # 'look', 'on' or 'off'
$Where  = 'OU=Workstations,DC=corp,DC=example'         # the OUs to close. Begin with workstations, never with domain controllers
$Allow  = '10.0.0.5'                          # the address you work from stays open

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'on', 'off') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory, GroupPolicy
$domain = Get-ADDomain
$dc     = $domain.PDCEmulator
$name   = 'IR Stop spread between machines'
$ours   = @($Allow | ForEach-Object { $a = "$_".Trim(); if ($a -notmatch '^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$' -or -not ($a -as [Net.IPAddress])) { throw "'$_' isn't an IPv4 address." }; $a })
if ($Action -ne 'look' -and -not (Test-Path "\\$dc\SYSVOL\$($domain.DNSRoot)\Policies" -ErrorAction SilentlyContinue)) { throw "The policy share on $dc is closed, and a policy travels through it. Open it first, with the script of switch D5, then do this and close it again." }
$places = @(foreach ($ou in $Where) {
    if ($ou -eq $domain.DistinguishedName -or $ou -eq $domain.DomainControllersContainer) { throw "Not here: $ou holds the domain controllers, and closing them stops the whole domain." }
    try { $place = Get-ADOrganizationalUnit $ou -Server $dc } catch { throw "There is no $ou in $($domain.DNSRoot). Put the path of your own department in `$Where. $($_.Exception.Message)" }
    if (Get-ADComputer -LDAPFilter '(primaryGroupID=516)' -SearchBase $ou -Server $dc) { throw "Not here: a domain controller is in $ou." }
    $place
})
$computers = @($places | ForEach-Object { Get-ADComputer -Filter 'Enabled -eq $true' -SearchBase $_.DistinguishedName -Server $dc })
$policy    = Get-GPO -Name $name -Server $dc -ErrorAction SilentlyContinue

if ($Action -eq 'on') {
    if ($policy) { throw "The policy '$name' exists already. Use 'off' first." }
    function Get-Number([string] $Ip) { $b = [Net.IPAddress]::Parse($Ip).GetAddressBytes(); [Array]::Reverse($b); [int64] [BitConverter]::ToUInt32($b, 0) }
    function Get-Address([int64] $Number) { $b = [BitConverter]::GetBytes([uint32] $Number); [Array]::Reverse($b); (New-Object Net.IPAddress (, $b)).ToString() }
    $from = [int64] 1   # every address except yours
    $around = @(foreach ($n in $ours | ForEach-Object { Get-Number $_ } | Sort-Object -Unique) { if ($n -gt $from) { "$(Get-Address $from)-$(Get-Address ($n - 1))" }; $from = $n + 1 }) + "$(Get-Address $from)-255.255.255.254"
    $policy = New-GPO -Name $name -Server $dc -Comment 'Made during an incident. Blocks file sharing, remote control and remote calls between machines.'
    $store  = Open-NetGPO -PolicyStore "$($domain.DNSRoot)\$name" -DomainController $dc
    $ports  = '22', '135', '139', '445', '3389', '5985', '5986'
    New-NetFirewallRule -GPOSession $store -DisplayName $name -Direction Inbound -Action Block -Profile Any -Protocol TCP -LocalPort $ports -RemoteAddress $around | Out-Null
    New-NetFirewallRule -GPOSession $store -DisplayName "$name (IPv6)" -Direction Inbound -Action Block -Profile Any -Protocol TCP -LocalPort $ports -RemoteAddress '::/1', '8000::/1' | Out-Null
    Save-NetGPO -GPOSession $store
    foreach ($p in $places) { New-GPLink -Guid $policy.Id -Target $p.DistinguishedName -Server $dc -Order 1 | Out-Null }
}
if ($Action -eq 'off') { if (-not $policy) { 'There is nothing to remove.'; return }; Remove-GPO -Guid $policy.Id -Server $dc }
if ($Action -ne 'look') {
    if (Get-Command repadmin -ErrorAction SilentlyContinue) { repadmin /syncall $dc $domain.DistinguishedName /d /e /P /q | Out-Null } else { 'This machine has no repadmin, so the controllers copy the change in their own time.' }
    # A machine asks the controller next to it, so wait until each one has the change, for two minutes at most
    $version = if ($Action -eq 'on') { (Get-GPO -Guid $policy.Id -Server $dc).Computer.DSVersion }
    function Test-Arrived([string] $Server) {      # the policy, its files and its links, or none of them
        if ($Action -eq 'off') { return -not (Get-ADObject -LDAPFilter "(cn={$($policy.Id)})" -SearchBase "CN=Policies,CN=System,$($domain.DistinguishedName)" -Server $Server) }
        $has = (Get-GPO -Guid $policy.Id -Server $Server).Computer
        $has.DSVersion -eq $version -and $has.SysvolVersion -eq $version -and -not ($places | Where-Object { "$((Get-ADObject $_.DistinguishedName -Server $Server -Properties gPLink).gPLink)" -notmatch $policy.Id })
    }
    $until = (Get-Date).AddMinutes(2)
    foreach ($c in (Get-ADDomainController -Filter * -Server $dc).HostName) {
        do {
            Write-Progress 'Waiting until every controller has it' $c
            $state = try { if (Test-Arrived $c) { 'has the change' } else { 'NOT YET. Machines that ask this one follow when it has copied the change' } } catch { "NO ANSWER. $($_.Exception.Message)" }
        } until ($state -eq 'has the change' -or (Get-Date) -gt $until -or (Start-Sleep 2))
        "${c}: $state"
    }
    # Machines ask for new policies every 90 to 120 minutes. This asks those that answer to do it now
    $names = @($computers | ForEach-Object { if ($_.DNSHostName) { $_.DNSHostName } else { "$($_.Name).$($domain.DNSRoot)" } })
    if ($names.Count -gt 400) { "The change is out, and each machine asks for it within two hours. Telling $($names.Count) machines to do it now takes a while. You can stop that with Ctrl+C." }
    $told  = @{}; [void] [Threading.ThreadPool]::SetMinThreads(200, 200)
    function Wait-Some($Tasks, [int] $Milliseconds) { try { [void] [Threading.Tasks.Task]::WaitAll(@($Tasks | Where-Object { $_ }), $Milliseconds) } catch { } }      # an error only means that one of them failed
    for ($i = 0; $i -lt $names.Count; $i += 200) {      # see who answers first, 200 at a time. A laptop that is off would cost a minute otherwise
        Write-Progress 'Telling the machines' "$i of $($names.Count)" -PercentComplete (100 * $i / $names.Count)
        $tries = @(foreach ($n in $names[$i..[Math]::Min($i + 199, $names.Count - 1)]) { [pscustomobject]@{ Name = $n; Look = $(try { [Net.Dns]::GetHostAddressesAsync($n) } catch { }); Client = New-Object Net.Sockets.TcpClient; Call = $null } })
        Wait-Some $tries.Look 5000      # old computer accounts often have no address any more
        foreach ($t in $tries) {
            $ip = if ("$($t.Look.Status)" -eq 'RanToCompletion') { $t.Look.Result | Where-Object { "$($_.AddressFamily)" -eq 'InterNetwork' } | Select-Object -First 1 }
            if ($ip) { try { $t.Call = $t.Client.ConnectAsync($ip, 135) } catch { } }
        }
        Wait-Some $tries.Call 3000
        $up = @($tries | Where-Object { $_.Client.Connected } | ForEach-Object { $_.Name })
        foreach ($t in $tries) { $t.Client.Close() }
        foreach ($n in $up) { try { Invoke-GPUpdate -Computer $n -Target Computer -RandomDelayInMinutes 0 -Force; $told[$n] = $true } catch { } }
    }
    $rest = @($names | Where-Object { -not $told[$_] })
    "$($told.Count) of $($names.Count) machines were told to refresh now."
    if ($rest) { "$($rest.Count) didn't answer. They follow by themselves, within two hours of being on the network: $(($rest | Select-Object -First 20) -join ', ')$(if ($rest.Count -gt 20) { ', ...' })" }
}
"'$name' is $(if (Get-GPO -Name $name -Server $dc -ErrorAction SilentlyContinue) { 'on' } else { 'off' }). $($computers.Count) machines in: $($Where -join ' | ')"
}
