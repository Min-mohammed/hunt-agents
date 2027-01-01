---
id: onprem-prepare
path: /on-premises/prepare
title: "On-premises: set up your access and tools"
nav: Set up your access and tools
group: Get ready
env: onprem
slot: prepare
desc: Accounts they can't know, a clean machine, a road to every controller's screen, a copy of the settings, and the logs that Windows leaves off.
---

> [!CAUTION]
> **You are responsible for what you run.** From here on the pages hold scripts that switch off accounts, close controllers and reset keys. Read each one, test it outside production, and get approval. See the [disclaimer](#/disclaimer).

Fill in your [incident details](#params) first. Then every command on every page has them.

## Rights you need

| To do this | You need |
| --- | --- |
| Disable accounts, block remote access to domain controllers, reset krbtgt | Domain Admins, with an [account of your own](#/d1/way-in) that nobody else has used |
| Block certificate authentication | Domain Admins of the first domain. With several domains, Enterprise Admins |
| Separate Active Directory from Entra ID | Domain Admins here, and Hybrid Identity Administrator there. Also Global Administrator if you have Exchange hybrid, and Privileged Role Administrator to take cloud roles away |
| Reach a controller's screen | An administrator of the hypervisor, or a key to the server room |
| Isolate machines | Access to the console of your endpoint protection, or to the network switches |
| Bring the domain back from nothing | The restore mode password (DSRM), and a backup made for Active Directory |

## Check your way back in

A domain has no emergency entrance of its own. Make one:

- [ ] Two new administrator accounts exist, [made at the screen of a controller](#/d1/way-in). Their passwords are on paper.
- [ ] You can open the screen of every controller without signing in to the domain first. Try it now.
- [ ] The people who run the hypervisor can sign in to it when the domain is down.
- [ ] You know the restore mode password of one controller, and somebody has tried it.
- [ ] One copy of the domain is [out of reach](#/d10/copy).

## Work from a clean machine

**Never looked after a domain?** [How to run a script](#/onprem-how) goes through it step by step.

Use a machine that was installed new, or a domain controller's own screen. The machine that you type an administrator's password on has to be safer than the ones you want to save.

It needs Windows PowerShell 5.1, which Windows 10, Windows Server 2016 and everything newer have, and the Active Directory tools:

```powershell risk=reversible title="On a server: add the tools the scripts use"
Install-WindowsFeature RSAT-AD-PowerShell, GPMC | Format-Table Success, RestartNeeded -AutoSize
```

There may be no internet when you need the scripts. [Save them](#/onprem/take-the-scripts-with-you) today, all in one download.

## Save the state before you change it

The copy is your evidence of what the attacker changed, and it helps you to put things back. It holds accounts, groups, controllers, trusts, the rights on the domain, and a full backup of every policy. It holds no passwords of accounts. An old policy, or a script in one, can hold a password, so treat the folder as a secret.

```powershell risk=readonly title="Copy the settings of the domain to a folder" file=ad-save-state.ps1
```

Run it on a controller or on your clean machine. Then take the folder off the network. It is a map of who may do what.

A policy that they changed later can come back from it, with `Restore-GPO -Name '<policy>' -Path '<folder>\policies'`. This is no backup of the domain itself. [D10](#/d10/copy) has that.

## Turn on the logs you will need

Logs don't reach back. Windows leaves some of the most useful ones off, and overwrites the rest when the log is full.

| Log | Tells you | Is it on? |
| --- | --- | --- |
| Sign-ins on each machine (4624, 4625) | Who came in, from where, and how | Yes on servers. Only on the machine itself, unless you collect it |
| Changes to accounts and groups (4720, 4738, and 4728, 4732 and 4756 for new members of a group) | New administrators, and passwords that were reset | Yes on controllers, for success |
| Kerberos tickets (4768, 4769) | Which ticket was given to whom. You need it to notice forged ones | Look. Microsoft's stronger recommendation is success and failure[^ad-audit] |
| Copying of passwords (4662) | Somebody who acts like a controller | Look. It also needs an audit rule on the domain |
| Programs that start (4688) | What they ran | No[^ad-audit] |
| Changes to policies (5136) | Who touched a policy or a right in the directory | Look |

See what a controller records today:

```powershell risk=readonly title="On a controller: what is logged, and how much fits"
auditpol /get /category:*
Get-WinEvent -ListLog Security | Select-Object LogName, @{ n = 'SizeMB'; e = { [int] ($_.MaximumSizeInBytes / 1MB) } }, RecordCount, LogMode
(Get-WinEvent -LogName Security -Oldest -MaxEvents 1).TimeCreated
```

The last line is the oldest event that is left. If that was this morning, copy the log away now.

Do your controllers send their events to Microsoft Sentinel? Then look at which set it collects. The one called *Common* leaves out tickets for servers (4769), new scheduled tasks (4698) and deleted objects (5141).[^sentinel-sets] A hunt for one of these finds nothing then, whatever happened. Choose *All security events* for your controllers, or add these numbers.

## Do these on a quiet day

- [ ] Security logs of all controllers go to a place that no domain account can change.
- [ ] Administrators work with separate accounts, from separate machines, and never sign in to an ordinary workstation.
- [ ] Every machine has a local administrator password of its own.[^laps]
- [ ] [Workstations refuse connections](#/d9) from other workstations. Few programs need them.
- [ ] krbtgt has been reset in the last half year, so you know that it works.
- [ ] Controllers can't reach the internet, except for the addresses that your security tools on them need.[^dc-internet]
- [ ] Backup and hypervisor have accounts outside the domain.
- [ ] You did a practice run of [every script](#/onprem/take-the-scripts-with-you), and wrote down how long it took.
