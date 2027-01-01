---
id: tier0
path: /kill-switches/tier-0-devices
title: Isolate a tier 0 machine
nav: Isolate a tier 0 machine
also: ["Cut off a tier 0 machine", "Cut off a machine that controls the rest"]
group: "On-premises kill switches"
desc: Tier 0 is the name for machines that control all the others, such as domain controllers, certificate authorities, sync servers and hypervisors. How to cut each one off, and what not to do to it.
---

Tier 0 is every machine that can take over the whole company if somebody else runs it. Contain it like any other machine, but think one step further: what depends on it, and what did it know?

> [!IMPORTANT]
> Don't switch it off and don't restore it from a backup yet. Memory holds the attacker's program and often their keys. Save the memory, cut the network, and then decide.

## Which device is it?

| Device | Why it matters | Cut it off with | Then, because of what it knew | Don't |
| --- | --- | --- | --- | --- |
| Domain controller | Holds every password in the domain | [Isolate it](#/tier0/isolate), if another controller is clean. Otherwise [D4](#/d4) | [D1](#/d1), and [D3](#/d3) twice | Isolate the last one, or bring it back from a snapshot |
| Read-only domain controller | Holds the passwords of one site | Isolate it | Delete its account, and choose to reset the passwords it held | Treat it as harmless |
| Certificate authority | Can make a sign-in for anybody | [D6](#/d6), then isolate it | A new authority, if its key could be copied | Only revoke the bad certificate |
| AD FS server | Signs people in to the cloud | Isolate it, once emergency access works | [Rotate its signing certificate twice](#/s15/adfs) | Rotate once |
| Entra Connect or pass-through agent | Reads or checks every password | [D7](#/d7), then isolate it | Reset the sync account, build a new server | Restart it to see if it helps |
| Administrator's workstation | Every password typed there is known | Isolate it | Switch off the accounts used on it, then new hardware or a new installation | Clean it and hand it back |
| Hypervisor and its management server | Can copy or start any machine on it | [X4](#/x4) | Everything that ran on it, controllers included | Isolate the host while your controllers run on it |
| Backup server | Can restore, read or delete everything | [X4](#/x4) | The passwords it stores, and the copies it holds | Join it to the domain again |
| Software distribution, such as Configuration Manager or WSUS | Runs programs on every machine | Stop its services, then isolate it | Every account it stores for installing software | Forget its distribution points |
| Remote support tool, monitoring, security console | Runs commands on every machine | [X1](#/x1) | Its administrators and its API keys | Trust an alert that says all is well |
| Server management card (iLO, iDRAC) | The screen and the power button, from afar | Unplug its network cable, or close its network | Its password and its firmware | Leave it on the office network |
| Key storage device (HSM) | Holds the keys of others | Close its network, keep it powered | The accounts that may use it | Reset it, because that erases the keys |

:::step evidence | Save the memory | 10 min | Nothing. This is evidence | readonly
For a virtual machine, take a snapshot that includes memory. It needs no program on the machine. The machine can stand still while its memory is written, longer if it has a lot of it, so somebody who is connected may notice. Copy the snapshot somewhere else afterwards, because it holds every password the machine knew. If damage is being done right now, do [step 2](#/tier0/isolate) first. Memory survives a pulled cable.

#### [Hyper-V](#tab/hyperv)

```powershell risk=readonly title="On the Hyper-V host: keep the machine's memory and disks as they are now"
Set-VM -Name '<vm>' -CheckpointType Standard      # Standard includes memory. The default doesn't
Checkpoint-VM -Name '<vm>' -SnapshotName "IR $(Get-Date -Format 'yyyy-MM-dd HH-mm')"
```

#### [VMware](#tab/vmware)

```powershell risk=readonly title="With PowerCLI: keep the machine's memory and disks as they are now"
Connect-VIServer '<vcenter-or-host>'
New-Snapshot -VM '<vm>' -Name "IR $(Get-Date -Format 'yyyy-MM-dd HH-mm')" -Memory -Quiesce:$false
```

These lines were compared with VMware's reference[^powercli-snapshot], but they weren't run for this playbook. Try them on a machine that doesn't matter first.

#### [A physical machine](#tab/physical)

Capture memory with your forensic tool, from a USB drive, at the machine itself. Don't sign in with an account that has rights anywhere else.

---

This is evidence and nothing more. Never go back to this snapshot on a domain controller.
:::

:::step isolate | Cut its network | 5 min | The attacker's connection, and anything the machine can reach | disruptive
From the best way to the last resort. If the attacker runs as administrator on the machine, they can undo whatever you do on that machine. They can't undo what you do on the hypervisor or the switch.

#### [Hypervisor](#tab/hyperv)

```powershell risk=disruptive title="On the Hyper-V host: note the switch, then pull the cable"
Get-VMNetworkAdapter -VMName '<vm>' | Select-Object VMName, Name, SwitchName, MacAddress | Export-Csv '.\<vm>-network.csv' -NoTypeInformation -Encoding UTF8
Get-VMNetworkAdapter -VMName '<vm>' | Disconnect-VMNetworkAdapter
# Undo: Connect-VMNetworkAdapter -VMName '<vm>' -SwitchName '<switch>'
```

```powershell risk=disruptive title="VMware, with PowerCLI: pull the cable, also for the next start"
Get-VM '<vm>' | Get-NetworkAdapter | Select-Object Parent, Name, NetworkName, MacAddress | Export-Csv '.\<vm>-network.csv' -NoTypeInformation -Encoding UTF8
Get-VM '<vm>' | Get-NetworkAdapter | Set-NetworkAdapter -Connected:$false -StartConnected:$false -Confirm:$false
# Undo: the same line with -Connected:$true -StartConnected:$true
```

The lines for VMware were compared with its reference[^powercli-network], but they weren't run for this playbook.

You still have the screen, through the hypervisor.

#### [Defender for Endpoint](#tab/mde)

If the machine is onboarded, choose **Isolate device** on its page. The sensor stays connected, so you can go on looking. It lifts by itself after seven days, so write down when that is.[^mde-isolate] For many machines at once, use [X2](#/x2).

Isolating a Hyper-V host cuts off every machine that runs on it.[^mde-isolate]

#### [Azure](#tab/azure)

[Scenario 18, step 1](#/s18/isolate) has the network rules for a virtual machine in Azure.

#### [Switch port](#tab/port)

For a physical machine, close its port on the network switch. Leave the power on. Check that it has no second cable, no wireless card, and no [management card](#/tier0/which-device-is-it) that is still connected.

#### [On the machine](#tab/local)

Use this when you can't reach any of the others in time. It closes everything in both directions, except the address you work from. If the machine gets its own address from a DHCP server, that server stays open too. Set `$Mode` to `'everything'`.

```powershell risk=disruptive title="On the machine: close the network, with a way back" file=machine-close.ps1
```

It opens again by itself after ten minutes, unless you confirm with the line it prints.

---
:::

:::step dc | If it is a domain controller | 30 min | The domain staying in their hands | irreversible
With one clean controller left, the domain can go on without this one. If the lost controller had special roles, the script first moves them to the clean one. Then it takes out everything in the domain that leads to the lost one.[^dc-metadata] Cut its network before you start, and do this only when you've decided that it never comes back. There is no undo.

The first controller of a company usually holds two roles for the whole forest. To take those, your account has to be in **Schema Admins** and **Enterprise Admins** as well. The script tells you before it changes anything.

```powershell risk=irreversible title="On the clean controller: take over the roles, then forget the lost one" file=dc-take-over.ps1
```

Another role, called PDC, exists in every domain. The PDC of the first domain sets the clock for the whole forest.[^pdc-time] If you took over that one, give the new controller a time server on the same day. In any other domain, leave the clock as it is. Kerberos refuses a machine whose clock is more than five minutes away from the controller's.[^clock-skew]

```powershell risk=reversible title="On the controller that took over: tell it where to get the time"
w32tm /config /manualpeerlist:"<time-server>,0x8" /syncfromflags:manual /reliable:yes /update
w32tm /resync /rediscover
w32tm /query /source      # has to name your time server
```

Now do [D1](#/d1) and [D3](#/d3). Whoever ran a controller has every password hash and the key that makes tickets.

If no controller is clean, don't isolate the last one. Close it with [D4](#/d4), build a new one next to it, and then go through [recovery](#/recover).
:::

:::step distribution | If it hands out software | 15 min | Programs sent to every machine | disruptive
Configuration Manager can run anything as SYSTEM on every client. WSUS sends updates to every machine that asks. Stop the services first, so nothing new goes out.

```powershell risk=disruptive title="On the server: stop handing out software"
$services = 'SMS_SITE_COMPONENT_MANAGER', 'SMS_EXECUTIVE', 'WsusService'
Get-Service $services -ErrorAction SilentlyContinue | Set-Service -StartupType Disabled      # first all of them, so that none starts again
Get-Service $services -ErrorAction SilentlyContinue | Where-Object { $_.Status -notin 'Stopped', 'StopPending' } | ForEach-Object { $_.Stop() }
# Run the last line again until each one says Stopped. SMS_EXECUTIVE can take some minutes
Get-Service $services -ErrorAction SilentlyContinue | Select-Object Name, Status, StartType
```

Clients fetch their orders from a web site on this server or on another one, so [take that offline](#/x3) too. Then look at what was sent out in the last weeks, and to whom.
:::

:::step accounts | Switch off every account that signed in there | 15 min | Passwords the machine knew | disruptive
A machine keeps the passwords of people who signed in to it, of its services and of its scheduled tasks. Take them all as stolen.

A busy server's log may only go back a few hours, so look at its first line, and at the profiles too.

```powershell risk=readonly title="On the machine: who used it in the last 30 days, and whose passwords it keeps"
"The log goes back to $((Get-WinEvent -LogName Security -Oldest -MaxEvents 1).TimeCreated)"
# At the screen, by remote desktop, as a service or a task, or with a password that arrived in clear text (8)
$kinds = (2, 4, 5, 7, 8, 10, 11, 12, 13 | ForEach-Object { "Data[@Name='LogonType']=$_" }) -join ' or '
Get-WinEvent -LogName Security -FilterXPath "*[System[EventID=4624 and TimeCreated[timediff(@SystemTime) <= 2592000000]] and EventData[$kinds]]" -ErrorAction SilentlyContinue |
    Where-Object { "$($_.Properties[4].Value)" -match '^S-1-(5-21|12-1)-' } |      # people and services, not Windows itself
    Group-Object { "$($_.Properties[6].Value)\$($_.Properties[5].Value)" } | Sort-Object Count -Descending | Format-Table Count, Name -AutoSize
# Everybody who ever signed in at the screen has a profile, also when the log is too short
Get-CimInstance Win32_UserProfile -Filter 'Special = FALSE' | Sort-Object LastUseTime -Descending |
    Select-Object @{ n = 'Profile'; e = { $sid = $_.SID; try { ([Security.Principal.SecurityIdentifier] $sid).Translate([Security.Principal.NTAccount]).Value } catch { $sid } } }, LastUseTime | Format-Table -AutoSize
Get-CimInstance Win32_Service | Where-Object { $_.StartName -match '\\|@' -and $_.StartName -notmatch '^NT ' } | Format-Table Name, StartName -AutoSize
Get-ScheduledTask | Where-Object { $_.Principal.LogonType -eq 'Password' } | Format-Table TaskPath, TaskName, @{ n = 'User'; e = { $_.Principal.UserId } } -AutoSize
```

Mark those accounts as `disable` in the list from [D1](#/d1/list), and run the cut.
:::

:::step rebuild | Build it new | Days | Anything you missed | disruptive
A tier 0 machine that somebody else controlled doesn't come back. Install a new one from media you trust, on hardware or a host you trust. Give it new accounts, and let it be managed only from [workstations made for that](#/prepare).
:::

## Prove it

From another machine, nothing on the isolated one should answer. From the isolated one, nothing outside should. Then check that the business still runs without it: people sign in, names resolve, and backups are made.
