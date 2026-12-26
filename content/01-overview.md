---
id: overview
path: /playbook
title: "Azure: how containment works"
nav: How containment works
group: Stop the attacker
desc: Containment means shutting the attacker out. Here is why switching off an account isn't enough, and five rules for doing it so that it holds.
---

Everything here is about Azure and Entra ID. The row at the top opens the same page for the other places.

## Why switching off an account isn't enough

Whoever signs in to Microsoft's cloud gets a **token**, a digital badge that services accept without asking for the password again. The badge of a person or an app usually lasts 60 to 90 minutes.[^access-tokens] The badge of a machine lasts about 24 hours.[^mi-faq]

Switch off the account, and it gets no new badge. The ones that are already out go on working at most services until they run out. So shutting somebody out always has two halves:

| | What it does | For example |
| --- | --- | --- |
| **No new badges** | The attacker can't sign in again | Switch off the account, and end its sessions |
| **The old badge opens nothing** | They still have it, but the doors refuse it | Take away the account's rights in Azure, and close the network of the key vault |

Do only the first half, and the attacker can go on for up to a day. [What ends a stolen key or token](#/tokens) lists both halves for every kind.

## Where are you right now?

:::startbox
:::

## Five rules that decide whether containment holds

1. **Take away what the token opens.** Only a few services can refuse a token before it runs out (that is called continuous access evaluation). Everywhere else, nothing calls it back.[^saf-app][^cae] Removing an Azure role works within about 10 minutes, whoever holds the token. One case is slower: a built-in role with data access, given at a management group, can go on opening data for several hours.[^rbac-ts]
2. **Cut everything in one go.** ARTEX has a planner that hands short tasks to several workers.[^td-artex] Close one path, and the planner learns from it and tries another. Prepare every cut first, then make them all within the same few minutes.
3. **Cut access first, change passwords and keys second.** In one real break-in the defenders changed the keys of a storage account. The attacker, who still had an app account, simply listed the new ones.[^td-rules]
4. **Don't delete anything yet.** Azure accepts the tokens of a deleted managed identity until they run out, and you can't bring the identity back.[^mi-faq] Microsoft and the FBI both advise against deleting apps as a first step, because you lose their settings and the evidence.[^ms-storm0940][^fbi]
5. **Check with an old token.** A cut counts when a token from before the cut is refused after it. [Check that they're really out](#/prove) shows how.

## Why speed changes the plan

The attacker's steps take seconds. Most of your controls need minutes or hours. That gap is why every page here starts with what the token opens, and not with the token.

:::speedchart
:::

## Attack scenarios

[All attacks, step by step](#/scenarios) shows how each one works, how to find it and how to stop it. Do you only know which product was hit? Then [attacks by product](#/products) lists every way in.

## Kill switches

A kill switch shuts out a whole group at once. Use one when you can't tell what the attacker has, or when they keep coming back. First choose where, because a cut in one place doesn't reach the others. [Choose a kill switch](#/kill) helps if you aren't sure.

:::areas
:::

## What this playbook has and hasn't been tested against

- Every query ran against made-up logs and had to find the attack. Scripts ran against a simulated Azure and Entra ID tenant, on a simulated AWS and Google Cloud, on a Windows Server domain that was built for this, or on real Linux, Docker, database and Kubernetes software.
- Commands for SQL Server, Exchange, Teams, SharePoint, AD FS, VMware, Cisco and a few others are the exception. They were only checked on paper.
- **Nothing here has run against a live tenant, in a real AWS account or Google Cloud project, or in a real company's network.** Rehearse in a lab before you use a script in production.
- Where Microsoft's documentation is silent, the page says so. [What was tested, and what wasn't](#/limits) lists every one of those, with a way to test it.

> [!NOTE]
> This is a [personal project](#/author), and not a Microsoft publication. Diagrams are original drawings, and log records shown in them are illustrations with made-up values.
