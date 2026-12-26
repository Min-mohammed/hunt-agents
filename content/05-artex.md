---
id: artex
path: /playbook/how-artex-works
title: What ARTEX is, and how it attacks
nav: What ARTEX is
group: Learn how they attack
desc: What this hacking tool does, how fast it moves, which traces it leaves, and where it is weak.
---

ARTEX is an open-source tool, made for testing how well systems are protected, that hands the work of an attack to a team of AI agents. It appeared on GitHub in July 2026, its original repository was removed on 8 October, and forks, mirrors and a paid version remain in use.[^fbi] Google and Mandiant have seen it in live intrusions since late August 2026.[^gtig]

## How the engine works, and why partial containment fails

One agent plans. It keeps a shared map of everything they found, and hands out short tasks, called intents. Several other agents take the tasks and run real hacking tools.[^ms-artex] Play the diagram, then switch to **Contain** to see what a partial cut does.

```scene
id: engine
nodes:
  op: {x: 96, y: 190, icon: actor, t: Operator, s: Sets a goal}
  plan: {x: 352, y: 190, icon: brain, t: Planner agent, s: Issues intents}
  graph: {x: 352, y: 330, icon: graph, t: Knowledge graph, s: Assets and findings}
  w1: {x: 608, y: 70, icon: worker, t: Worker 1, s: Runs real tools}
  w2: {x: 608, y: 190, icon: worker, t: Worker 2, s: Runs real tools}
  w3: {x: 608, y: 310, icon: worker, t: Worker 3, s: Runs real tools}
  ten: {x: 864, y: 190, icon: cloud, t: Your tenant, s: Entra ID and Azure}
steps:
  - {path: [op, plan], t: The operator sets a goal, d: "A person supplies stolen credentials and an objective. The agents do much of the rest."}
  - {path: [plan, w1], t: The planner hands out intents, d: "Each intent is a short attack direction. Three workers per task is the default."}
  - {path: [w1, ten], t: Worker 1 tests a stolen credential, d: "It checks what the credential can do, in bursts of about 2 to 25 seconds.", log: {s: "Reported by GTIG", v: "test blob written and deleted in 330 to 400 ms"}, gain: [cred]}
  - {path: [w1, graph], t: The result goes into the graph, d: "Every success and every refusal becomes a fact the planner can use."}
  - {path: [graph, plan], t: The planner re-plans, d: "It reads the new facts and issues the next intents without waiting for a person."}
  - {path: [plan, w2, ten], t: Worker 2 follows a second path, d: "Role assignments, Key Vault, Kudu or Microsoft Graph. Paths run in parallel."}
  - {path: [plan, w3, ten], t: Worker 3 follows a third, d: "By the time an analyst reads the first alert, several paths are open.", gain: [paths]}
loot:
  cred: {t: A tested credential}
  paths: {t: Several open paths}
cuts:
  - {at: [w1, ten], t: A partial cut, d: "You disable one credential. Worker 1 is refused, writes that fact to the graph, and the planner sends the others another way.", time: Seconds to re-plan, kill: [cred]}
  - {at: [w2, ten], t: The second path, d: "Cut in the same window as the first, there is nothing left to re-plan around.", time: Same window}
  - {at: [w3, ten], t: The third path, d: "All three refusals arrive together. The planner has facts, but no way in.", time: Same window, kill: [paths]}
```

## What ARTEX and its operators did in Azure and Entra ID

Only behavior described in public reporting is listed. ARTEX's own code contains no Entra ID, Graph or Azure module. The operator and the model choose those steps with ordinary tools.[^td-artex]

| Reported behavior | Detail | Scenario |
| --- | --- | --- |
| Tested stolen Azure credentials | SAS tokens, service principals, Kudu credentials and storage keys, using test blobs and an 8-second deployment validation sweep over 11 resource types[^gtig] | [Storage keys](#/s7), [Control plane](#/s8) |
| Used leaked client secrets | Found in public GitHub code. One case went from search to Key Vault data in about five minutes[^ms-secrets] | [Leaked client secret](#/s2) |
| Rode a vendor's app into customer tenants | Sign-in attempts to more than 2,250 tenants through ConnectWise apps[^native] | [Vendor app](#/s3) |
| Made an app Global Administrator | A compromised app assigned the role to itself[^ms-storm0940] | [Vendor app](#/s3), [App persistence](#/s9) |
| Added credentials to other apps | For persistence, alongside changes to identities, groups and roles[^ms-storm0940] | [App persistence](#/s9) |
| Read Key Vault in bulk | Across multiple vaults[^ms-storm0940] | [Run Command to Key Vault](#/s1), [Vendor app](#/s3) |
| Ran commands on VMs and through Kudu | Scripts staged, run, and removed[^gtig][^ms-artex] | [Run Command](#/s1), [Kudu](#/s4) |
| Asked a metadata service for credentials | Through an XML external entity flaw, for the credentials of a role. Microsoft doesn't say in which cloud[^ms-artex] | [Web flaw to token](#/s5) |
| Went after keys of Azure resources | Used operations that return storage keys, app settings, connection strings, AKS credentials, and AI and ML datastores. Microsoft doesn't say which of them it got[^ms-secrets] | [AKS](#/s6), [AI services](#/s13) |
| Sprayed passwords | 151,000 failures against 327 accounts, peaking at 2,900 a minute, with no success seen in that campaign[^ms-storm0940] | [Password spray](#/s10) |
| Reached domain controllers | DCSync took the krbtgt key and cloud directory-sync credentials[^gtig] | [Hybrid pivot](#/s15) |

Actors named by Microsoft include Storm-0940, Storm-3358, Onyx Sleet, Pearl Sleet, Crystal Typhoon and Salt Typhoon.[^ms-artex]

## What it leaves behind

Treat branded strings as a gift, not a requirement. The agents pick many of them at run time, and the next run can pick others.[^td-artex]

| Trace | Where to look | How much to trust it |
| --- | --- | --- |
| User agents `artex-enrich/*` and `norma/*` | Web and gateway logs[^ms-artex] | High. Few other tools use them |
| User agent `azure-toolkit/1.0` | Entra sign-ins and Graph activity in the Storm-0940 case[^ms-storm0940] | Medium |
| `python-requests`, `Python-urllib`, `curl` | Entra sign-ins and Graph activity[^ms-storm0940] | Low alone. Common in automation |
| Names with numeric markers, such as `artex-probe-` | Files, accounts and email subjects[^gtig] | High while it lasts |
| Error codes 7000215 and 7000222, then a success | Service principal sign-ins[^ms-artex] | High. Investigate at once |
| Output sent to rotating `webhook.site` addresses | Server egress[^gtig] | High on a server |
| Hosts running the framework itself | The records of your endpoint protection. Microsoft's Sentinel repository has two community hunts for it[^sentinel-host][^sentinel-burst] | High, for insiders and staging hosts |

## Weaknesses you can use

- **It is loud.** Failed calls, dry runs and permission tests arrive in bursts. The [validate sweep](#/s8) and [write-then-delete](#/s7) hunts look for exactly that.
- **It gives up on a dead technique.** In the public code, a worker drops an approach after about three tries, and an intent runs for at most 20 minutes.[^td-artex] A clean, complete cut starves it.
- **It leans on credentials, not exploits.** Most reported cloud steps start with a secret that already worked. Removing long-lived secrets removes the entry.

> [!NOTE]
> Some scenarios here go beyond what has been publicly attributed to ARTEX, such as stolen browser cookies. They are included because an agent with a shell can do them, and because they are the hardest to contain. Each scenario page says what is attributed and what is not.

## MITRE ATT&CK techniques in the reporting

Technique IDs below come from the FBI's ARTEX notice.[^fbi]

| Tactic | Techniques relevant to Azure and Entra ID |
| --- | --- |
| Reconnaissance and discovery | T1595, T1580, T1087.004, T1069.003, T1526 |
| Initial access | T1190, T1078, T1195, T1199, T1606.002, T1552.001 |
| Persistence | T1078.004, T1098.001, T1505.003 |
| Privilege escalation | T1098.003, T1552.005, T1606 |
| Collection | T1555.006, T1530, T1114.002 |
| Command and control | T1090, T1090.003, T1572, T1071.001 |
