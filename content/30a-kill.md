---
id: kill
path: /kill-switches
title: Choose a kill switch
nav: Choose a kill switch
group: Stop the attacker
desc: "A kill switch shuts a whole group out at once. First choose where: the cloud, your own network or the rest. A cut in one place doesn't reach the others."
---

A kill switch stops people's work too. In return, you can be sure that the attacker is stopped. Use one when you can't list what the attacker has, or when smaller cuts keep failing. Each page has the script, what stops working, and the way back.

## Where is the attacker?

:::areas
:::

> [!IMPORTANT]
> No switch, and no combination of switches, takes back a secret that was already copied. Keys, tickets and passwords die only when you change them at the system that issued them.

## Not sure?

| What you see | Start with |
| --- | --- |
| Sign-ins, apps, roles or resources in Azure or Microsoft 365 that nobody recognizes | [Cloud, Microsoft](#/cloud) |
| An access key, a role or a machine in AWS that does things its owner can't explain | [Cloud, AWS](#/aws) |
| The same for a service account, a key or a machine in Google Cloud | [Cloud, Google](#/gcp) |
| A new domain administrator, a DCSync from a machine that isn't a domain controller, or a policy that nobody made | [On-premises](#/onprem) |
| File servers being encrypted, or the same program starting on many machines | [On-premises](#/onprem), with [D5](#/d5) and [D9](#/d9) first |
| A shell, a tunnel or a strange service on one or two machines | [Isolate those machines](#/x2). It's quicker than any switch |
| A web server that runs their commands | [Take the site offline](#/x3), then [scenario 21](#/s21) |
| They came in through a VPN, a remote support tool, a backup console or a pipeline | [Other](#/other) |
| Something that isn't in this table, or you can name everything they hold | [Bulk containment from a list](#/lists) for the cloud, or [the attack](#/scenarios) that fits |

## If they hold both sides

Most companies copy their accounts from Active Directory to Entra ID. While that link is open, each side can hand the other one back to the attacker. Work in this order:

1. Cut the link with [D7](#/d7). From then on, what you do on one side stays done.
2. Take back the side that decides about the other. For most companies that is Active Directory, with [D10](#/d10).
3. Run the [cloud switches](#/cloud) at the same time if you have the people for it. Two teams, one person who decides.
4. Open the link last, after both sides are [proven clean](#/prove).

## Before you pull one

Every script has a line above it that says where to run it, and shows each step. The whole way, from signing in to undoing it: [Azure](#/how), [AWS](#/aws-how), [Google Cloud](#/gcp-how), [your own network](#/onprem-how), [other systems](#/other-how).

- [ ] One named person owns the decision, and someone is writing down the time of every action.
- [ ] The business owner knows what stops, and for how long.
- [ ] You have a way back in that the switch doesn't touch, and you tested it in the last hour.
- [ ] The response team talks somewhere the attacker can't read.
- [ ] You know where your logs live, and the switch doesn't stop them.
- [ ] Memory is captured on any machine you're about to stop, or you have accepted losing it.
- [ ] You ran the practice version of the script and read what it would do.

The [Microsoft](#/cloud/before-you-pull-one) and [on-premises](#/onprem/before-you-pull-one) pages each add a few checks of their own.
