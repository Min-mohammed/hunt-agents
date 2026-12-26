---
id: onprem-prepare
path: /on-premises/prepare
title: "On-premises: prepare your responder session"
nav: Prepare your responder session
group: Get started
env: onprem
slot: prepare
desc: Accounts they can't know, a clean machine, a road to every controller's screen, a copy of the settings, and the logs that Windows leaves off.
---

> [!IMPORTANT]
> **The on-premises scripts aren't available yet.** They are still being tested on real Windows servers. Until then, a link to a [switch](#/onprem) such as D1 tells you what to do, but not with which command.

Fill in your [incident values](#params) first. Then every command on every page has them.

## Rights you need

| To do this | You need |
| --- | --- |
| Switch off accounts, close controllers, reset krbtgt | Domain Admins, with an [account of your own](#/d1/way-in) that nobody else has used |
| Stop certificate sign-ins, for all domains of the forest | Enterprise Admins |
| Cut the link to the cloud | Domain Admins here, and Hybrid Identity Administrator there |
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

Use a machine that was installed new, or a domain controller's own screen. The machine that you type an administrator's password on has to be safer than the ones you want to save.

## Save the state before you change it

The copy is your evidence of what the attacker changed, and it helps you to put things back. It holds accounts, groups, controllers, trusts, the rights on the domain, and a full backup of every policy. It holds no passwords.

> [!NOTE]
> **This Windows script isn't available yet.** It's still being tested on real servers.

Until then, `Backup-GPO -All -Path <folder>` in Windows makes the backup of the policies.

## Turn on the logs you will need

Logs don't reach back. Windows leaves some of the most useful ones off, and overwrites the rest when the log is full.

| Log | Tells you | Is it on? |
| --- | --- | --- |
| Sign-ins on each machine (4624, 4625) | Who came in, from where, and how | Yes on servers. Only on the machine itself, unless you collect it |
| Changes to accounts and groups (4720, 4738, and 4728, 4732 and 4756 for new members of a group) | New administrators, and passwords that were reset | Yes on controllers, for success |
| Kerberos tickets (4768, 4769) | Which ticket was given to whom. You need it to notice forged ones | Look. Microsoft recommends success and failure[^ad-audit] |
| Copying of passwords (4662) | Somebody who acts like a controller | Look. It also needs an audit rule on the domain |
| Programs that start (4688) | What they ran | No[^ad-audit] |
| Changes to policies (5136) | Who touched a policy or a right in the directory | Look |

## Do these on a quiet day

- [ ] Security logs of all controllers go to a place that no domain account can change.
- [ ] Administrators work with separate accounts, from separate machines, and never sign in to an ordinary workstation.
- [ ] Every machine has a local administrator password of its own.[^laps]
- [ ] [Workstations refuse connections](#/d9) from other workstations. Most companies never miss it.
- [ ] krbtgt has been reset in the last half year, so you know that it works.
- [ ] Controllers have no road to the internet.[^dc-internet]
- [ ] Backup and hypervisor have accounts outside the domain.
