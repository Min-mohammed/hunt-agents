---
id: onprem
path: /kill-switches/on-premises
title: On-premises kill switches
nav: All on-premises switches
group: "On-premises kill switches"
desc: Ten switches for your own network, which runs on Active Directory. What each one really stops, and what keeps working.
waiting: [before-you-pull-one]
---

These act on your own network: Active Directory, its domain controllers, and the machines that trust it. They don't end a session in Azure or Microsoft 365. For those, use the [cloud switches](#/cloud).

> [!IMPORTANT]
> **Not available yet.** The scripts for these switches are still being tested on real Windows servers. They appear when every one of them has passed.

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
    t: Password or hash of an ordinary user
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
    t: Password or hash of an administrator
    s: "Domain Admins, or the same power by another road"
    icon: key
    v:
      d1: [stop, "Refused at the next sign-in. The list also finds hidden ones, such as accounts that may copy all passwords."]
      d2: [stop, "Refused at the next sign-in, together with everyone else."]
      d3: ["no", With the password they simply get a new ticket.]
      d4: [part, "They can't run commands on a controller. They can still change accounts and groups in the directory."]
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
    t: Forged ticket
    s: "Golden ticket, made with the krbtgt key"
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
    t: Key of one server or service account
    s: "Silver ticket"
    icon: server
    v:
      d1: ["no", The ticket never passes a controller.]
      d2: ["no", The ticket never passes a controller.]
      d3: ["no", It isn't made with the krbtgt key.]
      d4: [part, "For a controller's own key it still opens files and the directory, but not remote control."]
      d5: ["no", A policy isn't needed to use a ticket.]
      d6: ["no", It isn't a certificate.]
      d7: ["no", It still works inside the network.]
      d8: ["no", The key is from your own domain.]
      d9: [part, It no longer opens the next workstation.]
  - id: dcs
    t: The right to copy every password
    s: DCSync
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
      d6: [stop, "Controllers refuse every certificate sign-in, good or bad."]
      d7: ["no", It still works inside the network.]
      d8: ["no", It is trusted in your own domain.]
      d9: [part, They can't hop from one workstation to the next.]
  - id: gpo
    t: A policy that runs their program
    s: On every machine it is linked to
    icon: gear
    v:
      d1: ["no", The policy is in place already. Machines keep fetching it.]
      d2: ["no", Machines fetch policies with their own accounts.]
      d3: ["no", Machines get a new ticket and carry on.]
      d4: ["no", Policies are files on a share that has to stay open for sign-ins.]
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
      d4: ["no", Controllers have no local accounts. Other machines aren't touched.]
      d5: ["no", It needs no policy.]
      d6: ["no", It isn't a certificate.]
      d7: ["no", Local accounts aren't in the cloud.]
      d8: ["no", Local accounts aren't part of a trust.]
      d9: [stop, The password no longer works from one machine to another.]
  - id: sess
    t: A program running on a machine
    s: "Shell, beacon or tunnel"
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
    t: The sync server or its accounts
    s: The road to and from the cloud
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
    t: An account from another domain
    s: Through a trust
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

