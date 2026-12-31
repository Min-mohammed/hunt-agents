---
id: onprem-first15
path: /on-premises/first-15-minutes
title: "On-premises: the first 15 minutes"
nav: The first 15 minutes
group: Stop the attacker
env: onprem
slot: first15
desc: Start from the one thing you know, cut in an order they can't undo, and know when to stop looking and lock the domain down.
---

Work from a clean machine. Assume that the attacker reads mail and chat, and listens where you type passwords. Use phones.

> [!IMPORTANT]
> **Do they have a domain administrator or a domain controller, and is it getting worse?** Skip this page and start the [full lockdown](#/d10). **Is something being encrypted right now?** Start with [D5](#/d5/stop) and [D9](#/d9/close), and then come back.

> [!TIP]
> **Never done this before?** [How to run a script](#/onprem-how) starts at the sign-in. Every script also has a line above it, **Where to run it**, that opens the steps.

## Start from what you know

| What you have | Do this first | Then |
| --- | --- | --- |
| An ordinary account that was taken over | Switch it off, reset its password, and end its sessions | Look at each machine it signed in to |
| An administrator you don't know, or one that acts strangely | [D4](#/d4/close), so that nobody switches it on again | [D1](#/d1) |
| Somebody copied all passwords | [D1](#/d1/list), which finds who is allowed to | [D3](#/d3), twice |
| Sign-ins that no controller handed a ticket for | [D1](#/d1), then [D3](#/d3) without the wait | [Tier 0](#/tier0) for the controller that the key came from |
| A policy nobody made | [D5](#/d5/stop) | [Find it](#/d5/find), and the account that made it |
| The same program starts on many machines | [D5](#/d5/stop) and [D9](#/d9/close) | [Isolate](#/x2) the machines that have it |
| A certificate nobody asked for | [D6](#/d6/authority) | [D1](#/d1), if it names an administrator |
| One infected workstation or server | [Isolate it](#/x2) | [Switch off every account](#/tier0/accounts) that signed in there |
| A domain controller, certificate authority or sync server | [Cut off a tier 0 machine](#/tier0) | [D10](#/d10), if they were on a controller |
| An account from another company or domain | [D8](#/d8/close) | Call the other side |
| Only an alert, or only a worry | [The first check](#/onprem-check), with nothing to fill in. Then [the hunts](#/hunts) | The row above that fits what they find |

## The order that works

| Move | What you do | Why it sits here |
| --- | --- | --- |
| 1. Your own way in | [Two new accounts](#/d1/way-in), made at the screen of a controller | Yours may be known. Everything after this needs one that isn't |
| 2. Copy the settings | [Save the state](#/onprem-prepare/save-the-state-before-you-change-it), while someone else goes on | It's your evidence, and half of your way back |
| 3. Cut the machine and the account you know | [Isolate](#/x2) the machine, then switch off the account | It's the one thing you're sure of. The machine first, or it takes the next password |
| 4. Close the controllers | [D4](#/d4/close) on each one | From now on, only you can run commands there |
| 5. Close the ways across | [D7](#/d7) to the cloud, [D9](#/d9) between workstations, [D8](#/d8) to other domains | They use these as soon as the first account is refused |
| 6. Cut the administrators, and end what is left alive | [D1](#/d1), then [sessions](#/d1/sessions) on servers, then [D3](#/d3) if they could have the key | Tickets outlive the account, and the new key has to be out of their reach |
| 7. Check, then change passwords | [Check that they're really out](#/onprem-prove) | A new password is safe only when nobody can copy it |

Don't reset passwords in the first minutes, apart from the accounts you know are stolen. Whoever can copy passwords copies the new ones too.

## When to stop looking and lock down

Use [D10](#/d10) when one of these is true:

- They were on a domain controller, or held the right to copy passwords, and you don't know since when.
- An administrator that you switched off is on again.
- A forged ticket was used.
- Backups or controllers are being deleted.
- You've cut twice and they came back twice.

It stops the whole company, except for work that is already in the cloud. Ask the business owner early, because the answer takes longer than the first script.

## Things that look like containment but aren't

| Action | What it leaves working | Do this instead |
| --- | --- | --- |
| Reset the password | Tickets they already have. With NTLM, even the old password for five more minutes[^ntlm-old] | Switch the account off, then reset, then end its sessions |
| Switch off the account | A ticket for one server, for up to 10 hours[^ad-service-life] | Cut that server off too, or change [its own password twice](#/d3/others) |
| End the session on a server | The ticket for that server, which opens a new session | Cut the server off, or change its password twice |
| Take the account out of Domain Admins | Rights that sit elsewhere, and tickets that still carry the group | [The list on D1](#/d1/list) |
| Reset krbtgt once | Forged tickets, because the previous key is still accepted[^krbtgt-reset] | [Twice](#/d3) |
| Reset krbtgt first | They copy the new key a minute later | [D1](#/d1) and [D4](#/d4) first |
| Revoke a certificate | Everything until controllers fetch the new list, and any certificate made with a stolen key | [D6](#/d6) |
| Switch off a bad policy | It makes machines drop its settings, which can include yours | [D5](#/d5/stop) first, then that one policy |
| Reboot or reinstall the machine at once | The accounts it knew, and the evidence in its memory is gone | [Save the memory](#/tier0/evidence), isolate, then rebuild |
| Pull a controller back from a snapshot | Old passwords come back, and copying between controllers can break | [Cut off a tier 0 machine](#/tier0/dc) |
| Scan for viruses | A stolen password isn't a virus | Cut the account |

## Call for help, and tell management

[The first 15 minutes for Microsoft's cloud](#/first15/call-for-help-early) has numbers to call and a [text for management](#/first15/tell-management-now-not-later) that work here too. Use the numbers on paper. If the phone system signs in to the domain, a lockdown stops it.
