---
id: onprem
path: /kill-switches/on-premises
title: On-premises kill switches
nav: Kill switches
also: All on-premises switches
group: "On-premises kill switches"
desc: Ten switches for your own network, which runs on Active Directory. What each one really stops, and what keeps working.
---

These act on your own network: Active Directory, its domain controllers, and the machines that trust it. They don't end a session in Azure or Microsoft 365. For those, use the [cloud switches](#/cloud).

:::switches onprem
:::

:::board onprem
:::

> [!IMPORTANT]
> Whoever has been a domain administrator can have every password hash in the domain. No switch takes those back. They die when the passwords change.

## What each switch stops

Select the things the attacker holds. The column totals show which switch covers most of them. Select a cell to see why.

```matrix for=onprem
cols: [d1, d2, d3, d4, d5, d6, d7, d8, d9]
rows:
  - id: pw
    t: User password or NT hash
    s: From a phish, a dump or a share
    icon: user
    v:
      d1: ["no", Only accounts with power over the domain are switched off.]
      d2: [stop, "Refused at the next sign-in, by NTLM and by Kerberos."]
      d3: ["no", With the password they simply get a new ticket.]
      d4: ["no", They can still sign in to everything except the controllers' remote control.]
      d5: ["no", A policy isn't needed to use a password.]
      d6: ["no", A password isn't a certificate.]
      d7: ["no", It still works inside the network.]
      d8: ["no", The account is in your own domain.]
      d9: [part, They can sign in to one workstation but not hop from there to the next.]
  - id: adm
    t: Domain admin password or hash
    s: "Or of an account with the same power by another road"
    icon: key
    v:
      d1: [stop, "Refused at the next sign-in. The list also finds hidden ones, such as accounts that may copy all passwords."]
      d2: [stop, "Refused at the next sign-in, together with everyone else."]
      d3: ["no", With the password they simply get a new ticket.]
      d4: [part, "The usual ways to run a command on a controller are closed. They can still change accounts and groups, and files on its disk."]
      d5: ["no", A policy isn't needed to use a password.]
      d6: ["no", A password isn't a certificate.]
      d7: ["no", It still works inside the network.]
      d8: ["no", The account is in your own domain.]
      d9: [part, They can sign in to one workstation but not hop from there to the next.]
  - id: tkt
    t: Kerberos ticket
    s: "Already issued, and copied from a machine"
    icon: tag
    v:
      d1: [part, "For administrators: nothing new after 20 minutes. Tickets for a server they already hold run up to 10 hours."]
      d2: [part, "Nothing new after 20 minutes. Tickets for a server they already hold run up to 10 hours."]
      d3: [part, "After the second reset nothing new. Tickets for a server they already hold run up to 10 hours."]
      d4: [part, The ticket no longer opens remote control of a controller.]
      d5: ["no", A policy isn't needed to use a ticket.]
      d6: ["no", The ticket is already issued.]
      d7: ["no", It still works inside the network.]
      d8: ["no", The account is in your own domain.]
      d9: [part, It no longer opens the next workstation.]
  - id: gold
    t: Golden ticket
    s: "A forged ticket, made with the krbtgt key"
    icon: ticket
    v:
      d1: ["no", "It can name any account, and controllers don't check whether that account is on for the first 20 minutes. They make a fresh one each time."]
      d2: ["no", "It can name any account, and controllers don't check whether that account is on for the first 20 minutes. They make a fresh one each time."]
      d3: [stop, "Dead after the second reset. One reset isn't enough, because controllers accept the previous key too."]
      d4: [part, It no longer opens remote control of a controller.]
      d5: ["no", A policy isn't needed to use a ticket.]
      d6: ["no", It was made with a key and not with a certificate.]
      d7: ["no", It still works inside the network.]
      d8: ["no", It was made in your own domain.]
      d9: [part, It no longer opens the next workstation.]
  - id: silver
    t: Silver ticket
    s: "Forged with the key of one server or service account"
    icon: server
    v:
      d1: ["no", "They make the ticket without a controller, and most servers accept it without asking one."]
      d2: ["no", "They make the ticket without a controller, and most servers accept it without asking one."]
      d3: ["no", It isn't made with the krbtgt key.]
      d4: [part, "For a controller's own key it still opens files and the directory, but not remote control."]
      d5: ["no", A policy isn't needed to use a ticket.]
      d6: ["no", It isn't a certificate.]
      d7: ["no", It still works inside the network.]
      d8: ["no", The key is from your own domain.]
      d9: [part, It no longer opens the next workstation.]
  - id: dcs
    t: DCSync rights
    s: The right to copy every password hash
    icon: branch
    v:
      d1: [stop, The list finds accounts that hold this right without being in any administrator group.]
      d2: [stop, Those accounts are off too.]
      d3: ["no", They copy the new key as well.]
      d4: ["no", "Copying passwords uses the same road that controllers use among themselves, so it stays open."]
      d5: ["no", It needs no policy.]
      d6: ["no", It needs no certificate.]
      d7: [part, The sync account is one of the holders. There can be others.]
      d8: ["no", The right is in your own domain.]
      d9: ["no", They talk to a controller and not to a workstation.]
  - id: cert
    t: Stolen or forged certificate
    s: Signs in without a password
    icon: file
    v:
      d1: [part, Refused for the administrators that are off. It works for every other name.]
      d2: [part, "Refused for people, because their accounts are off. A forged one can name a machine."]
      d3: ["no", With the certificate they simply get a new ticket.]
      d4: [part, It no longer leads to remote control of a controller.]
      d5: ["no", It needs no policy.]
      d6: [stop, "Controllers refuse certificates and keys, good or bad. Take off what is tied to an account as well."]
      d7: ["no", It still works inside the network.]
      d8: ["no", It is trusted in your own domain.]
      d9: [part, They can't hop from one workstation to the next.]
  - id: gpo
    t: Malicious Group Policy
    s: Runs their program on every machine it is linked to
    icon: gear
    v:
      d1: ["no", The policy is in place already. Machines keep fetching it.]
      d2: ["no", Machines fetch policies with their own accounts.]
      d3: ["no", Machines get a new ticket and carry on.]
      d4: ["no", "Policies are files on a share, and this switch leaves shares open. D5 closes that one."]
      d5: [new, "Machines that don't have it yet won't get it. On the others, what it put there stays."]
      d6: ["no", Policies need no certificate.]
      d7: ["no", Policies come from your own controllers.]
      d8: ["no", Policies come from your own controllers.]
      d9: ["no", It comes from the controllers and not from the next workstation.]
  - id: local
    t: Local administrator password
    s: The same one on many machines
    icon: key
    v:
      d1: ["no", Local accounts aren't in the domain.]
      d2: ["no", Local accounts aren't in the domain.]
      d3: ["no", Local accounts don't use Kerberos.]
      d4: ["no", "A controller has only one local account, for restore mode. Other machines aren't touched."]
      d5: ["no", It needs no policy.]
      d6: ["no", It isn't a certificate.]
      d7: ["no", Local accounts aren't in the cloud.]
      d8: ["no", Local accounts aren't part of a trust.]
      d9: [stop, The password no longer works from one machine to another.]
  - id: sess
    t: Shell, beacon or tunnel
    s: "A program that runs on a machine"
    icon: terminal
    v:
      d1: ["no", It needs no sign-in to keep running.]
      d2: ["no", It needs no sign-in to keep running.]
      d3: ["no", It needs no ticket to keep running.]
      d4: ["no", "On a controller, no new remote sessions. A program that already runs there stays."]
      d5: ["no", It no longer needs the policy that started it.]
      d6: ["no", It needs no certificate.]
      d7: ["no", It talks to the attacker and not to the cloud.]
      d8: ["no", It needs no sign-in.]
      d9: [part, "It can't spread from there, but it keeps running. Isolate the machine."]
  - id: sync
    t: Entra Connect server or its accounts
    s: The sync to and from the cloud
    icon: branch
    v:
      d1: [part, "The sync account is on the list, because it may copy passwords. The cloud side stays open."]
      d2: [part, The sync account is off. The cloud side stays open.]
      d3: ["no", The server gets a new ticket.]
      d4: ["no", It doesn't need remote control of a controller.]
      d5: ["no", It needs no policy.]
      d6: ["no", It uses its own credentials.]
      d7: [stop, "Its accounts and services are off, on both sides."]
      d8: ["no", It isn't a trust.]
      d9: ["no", It talks to a controller and to the cloud.]
  - id: trust
    t: Account from a trusted domain
    s: It comes in through a trust
    icon: building
    v:
      d1: [part, "Taken off the list by hand, because you can't switch off an account that lives elsewhere."]
      d2: ["no", The account lives in the other domain.]
      d3: ["no", The other domain vouches for it with its own key.]
      d4: [part, It no longer opens remote control of a controller.]
      d5: ["no", It needs no policy.]
      d6: ["no", The other domain signs it in.]
      d7: ["no", The trust is between domains and not with the cloud.]
      d8: [stop, "Refused everywhere, except where you allow it by name."]
      d9: [part, They can't hop from one workstation to the next.]
```

## Compare them

:::killtable onprem
:::

Is it one machine, such as a domain controller, a certificate authority or an administrator's workstation? [Isolate a tier 0 machine](#/tier0) shows how to cut off each kind, and what not to do to it.

## Before you pull one

Start with the [checks that hold for every switch](#/kill/before-you-pull-one). For the domain, add these:

- [ ] You have two administrator accounts that the attacker can't know: one for you, one for an emergency. [D1](#/d1/way-in) shows how to make them.
- [ ] Their passwords were set on a clean machine, after you noticed the attacker.
- [ ] You can reach a domain controller's own screen, through the hypervisor or in the server room. Several of these switches can lock out remote access.
- [ ] One domain controller has a [backup or a copy](#/d10/copy) that the attacker can't delete.
- [ ] You know the restore mode password (DSRM) of at least one controller.
- [ ] Your window is in [a folder of your own](#/onprem/work-in-one-folder). The scripts save their lists there.
- [ ] If accounts are copied to Entra ID, the link is [cut](#/d7), or somebody has decided to leave it open.

## More than one domain, or a lost controller

Each script works on one domain, the one you run it in. Whoever controls one domain of a forest can take the others, so do the same steps in each. Only the list on [D6](#/d6/ntauth) covers the whole forest at once.

Most scripts work through the controller that holds the PDC role, because every new password goes there first. Did you lose that one, or cut it off? Then give the role to a clean controller before you start:

```powershell risk=disruptive title="On a clean controller: take over the PDC role"
$me = $env:COMPUTERNAME
Move-ADDirectoryServerOperationMasterRole $me PDCEmulator -Server $me -Force -Confirm:$false
(Get-ADDomain -Server $me).PDCEmulator
```

If the old one never comes back, [remove it from the domain](#/tier0/dc) as well.

## Take the scripts with you

During an attack there may be no internet. Save the scripts on your administrators' workstations before you need them, and do a practice run every few months.

:::scriptkit
:::

As they are, they only look or make a practice run. One of them makes accounts as soon as you run it, and says so. The files are the ones that the pages show, and [each was tested on a real Windows Server](#/limits/how-this-was-checked).

- **Use Windows PowerShell**, the one that comes with Windows (`powershell.exe`). The scripts refuse PowerShell 7, because we didn't test them there.
- **On a domain controller, open it as administrator.** From an administrator's workstation, your account's rights in the domain are enough.
- **Do your machines only run approved scripts?** Then have these approved now. On the day itself that takes too long.

### Work in one folder

Many of the scripts save a list, and with it the way back, in the folder that your window is in. A window that was opened as administrator starts in one of Windows' own folders. So make a folder of your own, and go there first in every window that you open:

```powershell risk=reversible title="Make a folder for the lists, and go there"
Set-Location (New-Item -ItemType Directory "$env:USERPROFILE\IR" -Force)
```

Only you and that machine's administrators can open it. Keep a second copy on another clean machine, because without the lists there's no undo.

To change a list, use Notepad. Excel is fine for reading one, but don't save it there. It can save the list in a form that the scripts can't read.

### Will they work from here?

Run this once on every machine and with every account that you'd use in an emergency. It says which tools are missing, whether your account has enough rights, and which domain controllers don't take commands or don't copy changes.

```powershell risk=readonly title="Check the tools, your rights and every domain controller" file=onprem-ready.ps1
```

## Which combination fits

| What you see | Pull | Why |
| --- | --- | --- |
| A new or unknown domain administrator | [D4](#/d4), then [D1](#/d1) | Close the controllers first, so that no program there undoes your work. They can still change accounts until D1 is done, so run its list once more at the end |
| Somebody copied all passwords, or signs in without a trace of where the ticket came from | [D1](#/d1), then [D3](#/d3) twice | The copy includes the key that makes tickets. New passwords alone don't end forged tickets |
| Ransomware or the same program starts on many machines | [D5](#/d5) and [D9](#/d9) together | They stop the two ways it travels: policies from above, and file sharing from the side |
| Sign-ins with certificates that nobody asked for | [D6](#/d6), then [D1](#/d1) | A certificate outlives a password reset |
| Ordinary accounts are taken over faster than you can count | [D2](#/d2) | It covers everyone. Services that sign in as a user stop too |
| The attack crosses between the cloud and the domain | [D7](#/d7) first | Otherwise each side brings back what you cut on the other |
| The accounts come from a partner, a subsidiary or an old domain | [D8](#/d8) | You can't switch off an account that lives in someone else's domain |
| The attacker holds a domain controller or Domain Admins, and you've cut twice | [D10](#/d10) | Anything smaller can be undone by them |

## Undo in the opposite order

Open the domain from the inside out: tickets need no undo, then certificates, policies, accounts by group, the links between machines, trusts, and the cloud link last. At each stage run the [after-the-cut hunt](#/prove) for an hour before you open the next one. If something the attacker used comes back to life, close that stage again and find out why.
