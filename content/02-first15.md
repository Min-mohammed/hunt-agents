---
id: first15
path: /playbook/first-15-minutes
title: The first 15 minutes
nav: The first 15 minutes
group: Get started
desc: Pick what was stolen, get an ordered cut list, and fire it in one window.
---

Work from a clean device and a clean admin account. Assume the attacker can read email and chat in the tenant, so coordinate somewhere else.

> [!IMPORTANT]
> **Can't list what they hold, or losing control?** Skip the list and [choose a kill switch](#/kill). If they hold Global Administrator, go straight to [full lockdown](#/k10). If you already have a list of users, apps or resources, [turn it into a script](#/lists).

## Build your cut list

Select everything you know or suspect. The list below orders the work and links to the exact steps.

:::planner
:::

## The order that works

Seven moves, in this order, whatever the scenario. Moves 2 to 5 belong in the same window.

| Move | What you do | Why it sits here |
| --- | --- | --- |
| 1. Save state | Export policies, roles, app credentials and network rules. Start from [Prepare your responder session](#/prepare) | It is your evidence and your way back |
| 2. Evict the actor | Disable the users and apps the attacker signs in with, and revoke their sessions | They can undo everything that follows |
| 3. Strip rights | Remove Azure roles, vault access policies and database users from every stolen identity | The only cut that also works on tokens already stolen |
| 4. Close the network | Turn off public access on vaults, storage and databases | Stops replay from outside, even if you missed a role |
| 5. Stop new tokens | Remove credentials, detach identities, block metadata endpoints | Useless on its own, essential with move 3 |
| 6. Hold and prove | Replay an old token, then wait out the longest token lifetime | See [Prove containment](#/prove) |
| 7. Rotate | Change every secret the attacker could read, at the system that issued it | Safe only once nothing can read the new values |

Alongside moves 2 to 5, turn on the [emergency policies](#/policies). During the hold, [sweep the rest of the tenant](#/sweep).

> [!IMPORTANT]
> Do not wait for a full evidence export before urgent cuts. The FBI's ARTEX guidance says to preserve logs, and also not to delay urgent containment while exports run.[^fbi]

## Call for help early

Call before you need it. Use a phone, not the tenant's email or Teams.

| Who | How |
| --- | --- |
| Your cyber insurer and your lawyers | The number on the policy. Many policies want a call before you hire anyone |
| Microsoft | [Microsoft Incident Response](https://www.microsoft.com/en-us/security/business/microsoft-incident-response), or a support request with the highest severity |
| United States | CISA, day and night: 1-844-729-2472, report@cisa.gov, [cisa.gov/report](https://www.cisa.gov/report) |
| United Kingdom | [gov.uk/report-cyber](https://www.gov.uk/report-cyber) sends you to the right authority |
| Saudi Arabia | National Cybersecurity Authority: 936, is@nca.gov.sa, [nca.gov.sa](https://nca.gov.sa/en/report-incident) |
| Australia | ASD's ACSC, day and night: 1300 292 371, [cyber.gov.au](https://www.cyber.gov.au/report-a-cyber-security-incident) |
| Anywhere else | Your national CERT, and your data protection authority if personal data is involved |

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

Move from scoped cuts to a [kill switch](#/kill) when any of these is true:

- The attacker holds Global Administrator, User Access Administrator at root scope, or Owner on a management group.
- New identities, credentials or role assignments keep appearing after you cut.
- You can't list what the stolen identity can reach within your cut window.
- Data is leaving now and you can't name the path.
- Resources, backups or logs are being deleted.
- A domain controller or a domain administrator is lost. The steps for that are in [scenario 15](#/s15/krbtgt).

## Things that look like containment but aren't

| Action | What it leaves working | Do this instead |
| --- | --- | --- |
| Reset the password only | Cookies and tokens that came from a non-password sign-in[^refresh-tokens] | Disable the account, revoke sessions, then reset |
| Delete the leaked client secret only | Tokens already issued. In one lab they kept working on Microsoft Graph after the secret was gone[^lab] | Disable the service principal and strip its roles |
| Delete the managed identity or the VM | The stolen token, which Azure RBAC accepts until it expires[^mi-faq] | Remove its role assignments, delete it at close-out |
| Remove a managed identity from a group | Access through that group, for up to about 24 hours, because groups sit inside the token[^mi-best] | Remove the group's role assignment |
| Remove a Microsoft Graph app role | The role inside tokens already issued[^lab] | Disable the service principal as well |
| Turn on a blocking Conditional Access policy | Tokens and sessions that already exist. Resource providers can take up to a day to pick up policy changes[^cae] | Turn on the policy, then revoke sessions |
| Regenerate storage keys only | User delegation SAS tokens, which key rotation doesn't touch[^st-keys] | Also revoke the user delegation keys |
| Add a deny rule to a network security group | Connections that are already open[^nsg] | Add the rule, then restart or deallocate the VM |
| Apply a read-only lock | Everything on the data plane: blobs, secrets, databases[^locks] | Pair it with role removal and network closure |
| Cancel the subscription | Storage stays readable, and deletes still work[^sub-states] | Rotate keys, close networks and strip roles first |
