---
id: onprem-works
path: /on-premises
title: "On-premises: how containment works"
nav: How containment works
group: Stop the attacker
env: onprem
slot: works
desc: How a Windows domain decides who gets in, why switching off an account leaves a ticket alive, and which cut reaches which credential.
---

In your own network nobody asks a central service on every request. A server looks at a ticket, sees that it's signed with the right key, and opens the door. It doesn't call the domain controller to ask if the account is still on. This is why an attacker can go on working for hours after you switched the account off, and why containment on-premises is about keys and tickets as much as accounts. Codes such as [D1](#/d1) are the [kill switches for on-premises](#/onprem).

```scene
id: onprem-works
nodes:
  actor: {x: 96, y: 190, icon: actor, t: Attacker, s: On one workstation}
  dc: {x: 480, y: 60, icon: server, t: Domain controller, s: "Checks accounts, makes tickets"}
  srv: {x: 864, y: 60, icon: db, t: File server, s: "Checks only the ticket"}
  pc: {x: 480, y: 320, icon: vm, t: Next workstation, s: Same local password}
  krb: {x: 864, y: 320, icon: key, t: The krbtgt key, s: Signs every ticket}
steps:
  - {path: [actor, dc], t: Sign in with a stolen password, d: "The controller checks the account and hands out a ticket for the day.", log: {s: SecurityEvent, v: "4768 | adm.dana | 10.0.8.31"}, gain: [pw, tgt]}
  - {path: [actor, dc, srv], t: Trade it for a ticket to a server, d: "The file server sees a good ticket and opens. It doesn't ask the controller again.", log: {s: SecurityEvent, v: "4769 | cifs/files01"}, gain: [st]}
  - {path: [actor, pc], t: Hop to the next machine, d: "The local administrator has the same password everywhere. No controller is involved.", log: {s: "SecurityEvent, on that machine", v: "4624 | type 3 | Administrator"}, gain: [loc]}
  - {path: [actor, dc, krb], t: Copy the key that signs tickets, d: "With enough rights they copy every password in the domain, and this key with them. From then on they make their own tickets.", log: {s: SecurityEvent, v: "4662 | replication | from a workstation"}, gain: [gold]}
loot:
  pw: {t: "Password, valid until changed"}
  tgt: {t: "Ticket for the day, 10 h"}
  st: {t: "Ticket for one server, up to 10 h"}
  loc: {t: "Local password, valid until changed"}
  gold: {t: "Forged tickets, valid until the key changes twice"}
cuts:
  - {at: [actor, dc], pos: 0.4, t: Switch the account off, d: "No new sign-in. In this domain, the ticket they have buys nothing new after 20 minutes at most.", time: 20 minutes, kill: [pw, tgt]}
  - {at: [dc, srv], t: Cut the server off, d: "It never asks the controller again. Ending the session isn't enough, because the ticket opens a new one until it runs out.", time: "Minutes, or up to 10 hours if you wait", kill: [st]}
  - {at: [actor, pc], pos: 0.6, t: Close the road between workstations, d: "And give every machine a local password of its own.", time: Up to 2 hours, kill: [loc]}
  - {at: [dc, krb], t: Reset the krbtgt key twice, d: "First take away the right to copy it. After the second reset, every ticket made with the copied key is worthless.", time: "1 minute for each, 10 hours apart", kill: [gold]}
```

## Three things sign somebody in

Most of what goes wrong in a cut comes from mixing these up:

| | What it is | Who checks it | What ends it |
| --- | --- | --- | --- |
| Password or its hash | The secret itself. A hash is as good as the password for signing in over the network | The domain controller, at every NTLM sign-in and for the first Kerberos ticket | A new password, or an account that is off |
| Ticket | Proof that somebody signed in earlier, good for hours | The server it's for, on its own | Its end date. For the main ticket, also an account that is off for more than 20 minutes[^kile-20] |
| Key that signs tickets | Whoever has it makes any ticket they like | Nobody notices the difference | A reset, twice, because the previous key is still accepted[^krbtgt-reset] |

A certificate is a fourth one. It works like a password that a password reset doesn't change.

## What goes on after an account is off

| What they still have | Works for | Cut it with |
| --- | --- | --- |
| The ticket for the day | Up to 20 more minutes[^kile-20] | Nothing more to do in this domain. If they already had a ticket for another domain, that one works there until it ends |
| A ticket for one server | Until its end date, up to 10 hours. An open connection isn't cut when it ends[^ad-service-life] | Cut that server off until then, or change [its own password twice](#/d3/others). Then end [what is open](#/d1/sessions) |
| A program that runs on a machine | Until you stop it | [Isolate the machine](#/x2) |
| A local account | Always. The domain has no say in it | [D9](#/d9) |
| A forged ticket | Until the key has changed twice | [D3](#/d3) |

## The order matters more here than anywhere

In the cloud you can cut from above. In a domain nothing is above the domain administrators, so an attacker who is one of them can undo whatever you do. Each step here protects the next:

1. **Make an account they can't know,** at the screen of a controller. Everything else depends on it.
2. **Close the controllers** to everybody but you, with [D4](#/d4). Otherwise they switch their accounts on again.
3. **Close the road to the cloud,** with [D7](#/d7). Otherwise one side hands the other one back.
4. **Switch off the administrators,** with [D1](#/d1). It also takes away the right to copy the key.
5. **Reset the key twice,** with [D3](#/d3). Before step 4 it would be useless, because they would copy the new one.

## Five rules for a domain

1. **Never work with an account they could have seen.** If they copied the passwords, they have yours.
2. **Do it on every controller.** A change made on one takes time to reach the others, and one that missed it still lets them in. The scripts ask each controller.
3. **Look for power, not for names.** Many accounts can take over a domain without being in Domain Admins. [The list on D1](#/d1/list) finds them.
4. **Don't restore a controller from a snapshot.** Save the memory, cut the network, and decide afterwards. [Cut off a tier 0 machine](#/tier0) says why.
5. **Assume that every password is known** once they had a controller or the right to copy passwords. No switch takes a hash back.

## What a cut doesn't reach

- **The cloud.** A session in Microsoft 365 isn't in your domain. See the Azure tab at the top.
- **Things that never ask the domain:** the hypervisor, backup, network devices, Linux servers with their own accounts. The Other tab has those.
- **Machines that are switched off** or away from the network. They keep the last passwords they saw, 10 by default,[^ad-cached] and wake up with old rules.

## Where to go now

:::startbox onprem
:::

New to this attacker? [All attacks, step by step](#/scenarios) shows each one from the first step to the last, and [attacks by on-premises product](#/onprem-products) lists every way in.

> [!IMPORTANT]
> The scripts ran on real Windows Servers in a domain that was built for this, and not in a real company. [Limits](#/limits) says what that proves and what it doesn't. Do a practice run in yours first.
