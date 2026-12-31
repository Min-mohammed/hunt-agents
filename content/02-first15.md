---
id: first15
path: /playbook/first-15-minutes
title: "Azure: the first 15 minutes"
nav: The first 15 minutes
group: Stop the attacker
desc: Tick what was stolen. You get a list of what to shut, in the right order, with a link to each step.
---

Work from a clean computer and a clean administrator account. The attacker may read your email and chat, so coordinate somewhere else: by phone, or together in a room.

1. **Tick below what was stolen.** You get a list of what to shut.
2. **Shut all of it within the same few minutes.** One door at a time only teaches the agents to try the next one.
3. **Check with an old token** that they're really out.
4. **Then change passwords and keys.** Earlier, the attacker may read the new ones as well.

> [!IMPORTANT]
> **You can't tell what they have, or you're losing control?** Skip the list and [choose a kill switch](#/kill). If they have your top administrator role (Global Administrator), go straight to [full lockdown](#/k10). If they control your Windows domain, go to the [on-premises lockdown](#/d10). If you already have a list of users, apps or resources, [turn it into a script](#/lists).

> [!TIP]
> **Never done this before?** [How to run a script](#/how) starts at the sign-in. Every script also has a line above it, **Where to run it**, that opens the steps.

## Build your cut list

Tick everything you know or suspect. The list below then puts the work in order, and every line opens the exact step.

:::planner
:::

## The order that works

Seven moves, in this order, whatever the attack. Do moves 2 to 5 within the same few minutes.

| Move | What you do | Why it sits here |
| --- | --- | --- |
| 1. Save how it is | Export policies, roles, app credentials and network rules. Start from [Set up your access and tools](#/prepare) | It is your evidence and your way back |
| 2. Throw them out | Disable the users and apps the attacker signs in with, and end their sessions | Otherwise they can undo everything that follows |
| 3. Take rights away | Remove Azure roles, vault access policies and database users from every stolen identity | The cut that works on Azure tokens already stolen, wherever they are used from |
| 4. Close the network | Turn off public access on vaults, storage and databases | Stops stolen tokens from outside, even if you missed a role |
| 5. Stop new tokens | Remove credentials, detach identities, block metadata endpoints | Useless on its own, essential with move 3 |
| 6. Wait and check | Try an old token, then wait until the longest-lived one has run out | See [Check that they're really out](#/prove) |
| 7. Change secrets | Change every password and key the attacker could read, at the system that issued it | Safe only once nobody can read the new ones |

During moves 2 to 5, turn on the [emergency sign-in rules](#/policies). While you wait, [look for what they left behind](#/sweep).

> [!IMPORTANT]
> Do not wait for a full evidence export before urgent cuts. The FBI's ARTEX guidance says to preserve logs, and also not to delay urgent containment while exports run.[^fbi]

## Call for help early

Call before you need it. Use a phone, not the tenant's email or Teams.

| Who | How |
| --- | --- |
| Your cyber insurer and your lawyers | The number on the policy. Many policies want a call before you hire anyone |
| Microsoft | [Microsoft Incident Response](https://www.microsoft.com/en-us/security/business/microsoft-incident-response), or a support request with the highest severity |
| United States | CISA, day and night. It publishes two numbers: (888) 282-0870,[^cisa-central] and 1-844-729-2472 (1-844-Say-CISA), which its 30 November 2026 advisory on agentic attack tools, ARTEX among them, gives with contact@cisa.dhs.gov.[^cisa-agentic] Report page: [cisa.gov/report](https://www.cisa.gov/report) |
| United Kingdom | [gov.uk/report-cyber](https://www.gov.uk/report-cyber) sends you to the right authority |
| Saudi Arabia | National Cybersecurity Authority: 936, is@nca.gov.sa, [nca.gov.sa](https://nca.gov.sa/en/report-incident) |
| Australia | ASD's ACSC, day and night: 1300 292 371, [cyber.gov.au](https://www.cyber.gov.au/report-a-cyber-security-incident) |
| European Union | The response team of your country. ENISA keeps [the list](https://www.enisa.europa.eu/topics/incident-management/csirt-inventory)[^r-enisa] |
| Anywhere else | The response team of your country, often called CERT or CSIRT. FIRST keeps [a map of them](https://www.first.org/members/map)[^r-first] |
| Police | The office near you. Ask for cybercrime. In the United States, the [FBI's field office](https://www.fbi.gov/contact-us/field-offices) or [ic3.gov](https://www.ic3.gov/)[^q-psa] |
| Your data protection authority | If data about people is involved |

Reporting deadlines can be as short as hours. Your lawyers decide which ones apply.

## Tell management now, not later

People upstairs will ask the same five questions. Answer them before they do, and say when the next update comes.

```text title="First update. Fill in the blanks and send it from outside the affected tenant"
An attacker is inside our Microsoft cloud. We noticed on <date> at <time>.

What we know: <what they reached, in one sentence>. What we don't know yet: <the biggest gap>.
What we're doing: cutting their access in one go at <time>, then checking that it held.
What stops working: <systems and people affected>, for about <hours>.
What we need from you: a yes or no on <the decision> by <time>. If it has to go further, everyone will be signed out.
Next update: <time>, even if nothing has changed. Please don't reply by email or Teams. Call <name and number>.
```

## When to stop scoping and use a kill switch

Stop picking single accounts and use a [kill switch](#/kill) when one of these is true:

- The attacker holds Global Administrator, User Access Administrator at root scope, or Owner on a management group.
- New identities, credentials or role assignments keep appearing after you cut.
- You can't list what the stolen identity can reach in the time you have.
- Data is leaving now and you can't name the path.
- Resources, backups or logs are being deleted.
- A domain controller or a domain administrator is lost. The [on-premises switches](#/onprem) are for that.

## Things that look like containment but aren't

| Action | What it leaves working | Do this instead |
| --- | --- | --- |
| Reset the password only | Cookies and tokens that came from a non-password sign-in, and the refresh tokens that web apps hold[^refresh-tokens] | Disable the account, revoke sessions, then reset |
| Delete the leaked client secret only | Tokens already issued. In one lab they kept working on Microsoft Graph after the secret was gone[^lab] | Disable the service principal and strip its roles |
| Delete the managed identity or the VM | The stolen token, which Azure RBAC accepts until it expires[^mi-faq] | Remove its role assignments, delete it at the end |
| Remove a managed identity from a group | Access through that group, for up to about 24 hours, because groups sit inside the token[^mi-best] | Remove the group's role assignment |
| Remove a Microsoft Graph app role | The role inside tokens already issued[^lab] | Disable the service principal as well |
| Turn on a blocking Conditional Access policy | Tokens and sessions that already exist. Resource providers can take up to a day to pick up policy changes[^cae] | Turn on the policy, then revoke sessions |
| Regenerate storage keys only | User delegation SAS tokens, which key rotation doesn't touch[^st-keys] | Also revoke the user delegation keys |
| Add a deny rule to a network security group | Connections that are already open[^nsg] | Add the rule, then restart or deallocate the VM |
| Apply a read-only lock | The data itself: blobs, secrets, databases[^locks] | Pair it with role removal and network closure |
| Cancel the subscription | Storage may stay readable, and deletes still work[^sub-states] | Rotate keys, close networks and take roles away first |
