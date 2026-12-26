& {
$Mode  = 'remote-control'      # 'remote-control', 'internet', 'web' or 'everything'. The page says what each one does
$Allow = '10.0.0.5'   # the address you work from. For more: '10.0.0.5', '10.20.0.0-10.20.255.255'
$Undo  = 10                    # minutes until it opens again by itself, unless you confirm
$Run   = $false                # $false only shows what it would do. $true does it

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator first.' }
$name = "IR close $Mode"
$home1 = Join-Path $env:ProgramFiles 'IR'; $undoFile = Join-Path $home1 "undo-$Mode.ps1"
function Get-Number([string] $Ip) { $b = [Net.IPAddress]::Parse($Ip).GetAddressBytes(); [Array]::Reverse($b); [int64] [BitConverter]::ToUInt32($b, 0) }
if ($Mode -notin 'remote-control', 'internet', 'web', 'everything') { throw "There is no mode called '$Mode'." }
$ours = @(foreach ($a in $Allow) {
    $ends = @("$a".Split('-') | ForEach-Object { $_.Trim() })
    foreach ($e in $ends) { if ($ends.Count -gt 2 -or $e -notmatch '^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$' -or -not ($e -as [Net.IPAddress])) { throw "'$a' isn't an IPv4 address, or a range such as 10.20.0.0-10.20.255.255." } }
    if ($ends.Count -eq 2 -and (Get-Number $ends[0]) -gt (Get-Number $ends[1])) { throw "The range $a starts after its end." }
    $ends -join '-'
})

# The firewall has to be in charge here, or the rules would do nothing
if ((Get-Service mpssvc).Status -ne 'Running') { throw 'The Windows Firewall service is off. Cut this machine off at the hypervisor or the switch instead.' }
$profiles = @(Get-NetFirewallProfile -PolicyStore ActiveStore)
if ($profiles | Where-Object { "$($_.AllowLocalFirewallRules)" -eq 'False' }) { throw 'Group Policy tells this machine to ignore local firewall rules. Cut it off at the hypervisor or the switch instead.' }
if (Get-NetFirewallProfile -PolicyStore RSOP -ErrorAction SilentlyContinue | Where-Object { "$($_.Enabled)" -eq 'False' }) { throw 'Group Policy keeps the firewall off on this machine, so rules would do nothing. Take that setting out of the policy and run gpupdate first, or cut this machine off at the hypervisor or the switch.' }
$off = @($profiles | Where-Object { "$($_.Enabled)" -eq 'False' })

# Windows Firewall has no "everyone except", so make the ranges around the addresses that stay open
function Get-Address([int64] $Number) { $b = [BitConverter]::GetBytes([uint32] $Number); [Array]::Reverse($b); (New-Object Net.IPAddress (, $b)).ToString() }
function Get-Around([string[]] $Open) {
    $from = [int64] 1
    $pairs = foreach ($o in $Open) { $first, $last = $o -split '-'; if (-not $last) { $last = $first }; [pscustomobject]@{ First = Get-Number $first; Last = Get-Number $last } }
    foreach ($p in $pairs | Sort-Object First) { if ($p.First -gt $from) { "$(Get-Address $from)-$(Get-Address ($p.First - 1))" }; if ($p.Last -ge $from) { $from = $p.Last + 1 } }
    if ($from -le 4294967294) { "$(Get-Address $from)-255.255.255.254" }
}
if (-not (Get-Around $ours)) { throw "$Allow is the whole internet, so there is nothing left to close." }
$dhcp = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=TRUE AND DHCPEnabled=TRUE' | ForEach-Object { $_.DHCPServer } | Where-Object { $_ -match '^\d+\.' })
$private = '10.0.0.0-10.255.255.255', '100.64.0.0-100.127.255.255', '127.0.0.0-127.255.255.255', '168.63.129.16', '169.254.0.0-169.254.255.255', '172.16.0.0-172.31.255.255', '192.168.0.0-192.168.255.255', '224.0.0.0-239.255.255.255'
$dns = @(if ($Mode -eq 'internet' -and (Get-Command Get-DnsServerForwarder -ErrorAction SilentlyContinue)) { try { (Get-DnsServerForwarder).IPAddress | ForEach-Object { "$_" } | Where-Object { $_ -match '^\d+\.' } } catch { } })

$ports = @(if ($Mode -eq 'web') {      # the ports of the sites on this machine
    if (Get-Module -ListAvailable WebAdministration) { Import-Module WebAdministration; Get-WebBinding | Where-Object { $_.protocol -in 'http', 'https' } | ForEach-Object { $_.bindingInformation.Split(':')[-2] } | Sort-Object -Unique } else { '80', '443' }
})

$rules = @(switch ($Mode) {
    'remote-control' {   # Remote Desktop, PowerShell remoting and SSH
        @{ Direction = 'Inbound'; Protocol = 'TCP'; LocalPort = '22', '3389', '5985', '5986'; RemoteAddress = Get-Around $ours }
        @{ Direction = 'Inbound'; Protocol = 'UDP'; LocalPort = '3389'; RemoteAddress = Get-Around $ours }
        @{ Direction = 'Inbound'; Protocol = 'TCP'; LocalPort = '22', '3389', '5985', '5986'; RemoteAddress = '::/1', '8000::/1' }
        @{ Direction = 'Inbound'; Protocol = 'UDP'; LocalPort = '3389'; RemoteAddress = '::/1', '8000::/1' }
    }
    'internet' {
        @{ Direction = 'Outbound'; RemoteAddress = Get-Around ($private + $dns + $ours) }
        @{ Direction = 'Outbound'; RemoteAddress = '2000::/3' }
    }
    'web' {
        foreach ($kind in 'TCP', 'UDP') { @{ Direction = 'Inbound'; Protocol = $kind; LocalPort = $ports; RemoteAddress = Get-Around $ours }; @{ Direction = 'Inbound'; Protocol = $kind; LocalPort = $ports; RemoteAddress = '::/1', '8000::/1' } }
    }
    'everything' {
        foreach ($way in 'Inbound', 'Outbound') { @{ Direction = $way; RemoteAddress = Get-Around ($ours + $dhcp) }; @{ Direction = $way; RemoteAddress = '::/1', '8000::/1' } }
    }
})
# 'remote-control' also closes services, scheduled tasks, the registry, WMI and orders to the DNS server to other machines.
# They share ports with the directory, so a port rule can't tell them apart. Windows can, by the number of the interface
$interfaces = [ordered]@{
    'services'        = '367abb81-9844-35f1-ad32-98f038001003'
    'scheduled tasks' = '86d35949-83c9-4044-b424-db363231fd0c', '1ff70682-0a51-30e8-076d-740be8cee98b', '378e52b0-c0a9-11cf-822d-00aa0051e40f'
    'registry'        = '338cd001-2244-31f1-aaaa-900038001003'
    'WMI and DCOM'    = 'f309ad18-d86a-11d0-a075-00c04fb68820', '000001a0-0000-0000-c000-000000000046', '4d9f4ab8-7d1c-11cf-861e-0020af6e7c57'
    'DNS orders'      = '50abc2a4-574d-40b3-9d66-ee4fd5fba076'      # an administrator can tell the DNS server to load a program
}
$filters = @(if ($Mode -eq 'remote-control') { foreach ($id in $interfaces.Values | ForEach-Object { $_ }) { foreach ($over in 'ncacn_np', 'ncacn_ip_tcp') { [pscustomobject]@{ Interface = $id; Over = $over; Key = [guid]::NewGuid().ToString() } } } })

"Stays open for: $($ours -join ', ')$(if ($Mode -eq 'everything' -and $dhcp) { " and the DHCP server $($dhcp -join ', ')" })$(if ($dns) { " and the DNS forwarders $($dns -join ', ')" })"
$rules | ForEach-Object { 'Block {0,-9} {1,-4} {2,-20} {3}' -f $_.Direction, $_.Protocol, ($_.LocalPort -join ','), ($_.RemoteAddress -join ', ') }
if ($filters) { "Close for other machines: $($interfaces.Keys -join ', ')" }
if ($off) { "The firewall is off for: $($off.Name -join ', '). It would be turned on with these rules only, and everything else allowed." }
if (Get-NetFirewallRule -Group $name -ErrorAction SilentlyContinue) { "This machine already has these rules. To start again, run $undoFile first."; return }
if (-not $Run) { 'Practice run. Nothing has changed.'; return }

# The way back comes first: a file with the undo, and a task that runs it unless you confirm
New-Item $home1 -ItemType Directory -Force | Out-Null
$back = @("Remove-NetFirewallRule -Group '$name' -ErrorAction SilentlyContinue")
$back += $filters | ForEach-Object { "netsh rpc filter delete filter filterkey=$($_.Key) | Out-Null" }
foreach ($p in $off) { $was = Get-NetFirewallProfile -Name $p.Name; $back += "Set-NetFirewallProfile -Name $($p.Name) -Enabled False -DefaultInboundAction $($was.DefaultInboundAction) -DefaultOutboundAction $($was.DefaultOutboundAction)" }
$back += "Unregister-ScheduledTask -TaskName '$name undo' -Confirm:`$false -ErrorAction SilentlyContinue"
Set-Content $undoFile $back -Encoding UTF8
$do   = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$undoFile`""
$when = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes($Undo)
Register-ScheduledTask -TaskName "$name undo" -Action $do -Trigger $when -User 'S-1-5-18' -RunLevel Highest -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries) -Force | Out-Null

foreach ($p in $off) { Set-NetFirewallProfile -Name $p.Name -Enabled True -DefaultInboundAction Allow -DefaultOutboundAction Allow }
if (Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { "$($_.Enabled)" -eq 'False' }) { & $undoFile; throw 'The firewall stays off on this machine, so nothing was closed. Cut it off at the hypervisor or the switch instead.' }
if ($Mode -eq 'everything') { New-NetFirewallRule -DisplayName "$name, let the responder in" -Group $name -Direction Inbound -Action Allow -RemoteAddress $ours | Out-Null }
foreach ($r in $rules) { New-NetFirewallRule -DisplayName $name -Group $name -Action Block -Profile Any @r | Out-Null }
if ($filters) {
    $lines = @('rpc', 'filter') + @($filters | ForEach-Object {
        "add rule layer=um actiontype=block filterkey=$($_.Key)"
        "add condition field=if_uuid matchtype=equal data=$($_.Interface)"
        "add condition field=protocol matchtype=equal data=$($_.Over)"
        'add filter'
    }) + 'quit'
    $script = Join-Path $home1 'filters.txt'; Set-Content $script $lines -Encoding ASCII
    $said = netsh -f $script 2>&1 | Out-String
    $made = netsh rpc filter show filter 2>&1 | Out-String
    $missing = @($filters | Where-Object { $made -notmatch $_.Key })
    if ($missing) { "WARNING: $($missing.Count) of $($filters.Count) interface filters were not made. $said" }
}
"`nDone. $(@(Get-NetFirewallRule -Group $name).Count) rules are on. They open again at $((Get-Date).AddMinutes($Undo).ToString('HH:mm')), unless you confirm."
'Now open a NEW connection from your own machine. If it works, confirm with this line:'
"Unregister-ScheduledTask -TaskName '$name undo' -Confirm:`$false"
}
