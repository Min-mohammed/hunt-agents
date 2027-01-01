---
id: run
path: /playbook/one-run-minute-by-minute
title: One ARTEX attack on Azure, minute by minute
nav: One attack, minute by minute
group: Learn how they attack
desc: A researcher let ARTEX loose on a made-up company and published the evidence. Follow it step by step, then see which defenses would have stopped it.
---

In December 2026 the researcher Renzon Cruz pointed ARTEX at Mizan Chain, a fictional payments company he built in Azure, and published the logs, disk images, memory and packet captures, with a few stated gaps.[^mizan1][^mizan2][^dataset] The agents started from the internet with one prompt and no credentials. It took them 4 hours and 14 minutes from their first request to make a help-desk account that they controlled Global Administrator.

It is a lab, not a victim. It is also the clearest public record of how these agents chain Azure together, and its middle section is the attack in [scenario 1](#/s1).

## Follow the run, then cut it

Times are UTC on 6 December 2026. The list starts with the Azure and Entra ID steps. Turn on the rest to see what happened around them. Then pick a cut and watch which steps fall away.

```run
planes:
  azure: Azure
  entra: Entra ID and Microsoft 365
  web: Web servers
  ad: On-premises AD
  k8s: Kubernetes
events:
  - {id: e1, t: "18:46:01", plane: web, h: First request to the public portal, d: "Within about 30 seconds the agents had downloaded a database backup from an open folder."}
  - {id: e2, t: "19:11", plane: web, h: Commands on a Linux server, d: "A SQL injection reached a database role that could run operating system commands.", gives: [lnx01]}
  - {id: e3, t: "19:20:13", plane: azure, h: "First managed identity token, and a dead end", d: "The Linux server's identity got tokens for Resource Manager, Key Vault, Storage and Graph. It held no roles. Seven reads came back 403.", needs: [lnx01], note: "This is what a contained identity looks like. The tokens were valid and useless."}
  - {id: e4, t: "19:35 to 19:39", plane: web, h: Web handlers uploaded to the Windows web server, d: "The identity-document upload form blocked .ashx but not .ASHX.", gives: [web01], link: "#/s18"}
  - {id: e5, t: "19:38:55 to 19:39:36", plane: azure, h: The web server's managed identity hands over tokens, d: "Resource Manager first, then Storage, Key Vault and Graph within a second of each other.", needs: [web01], gives: [mi], link: "#/s1"}
  - {id: e6, t: "19:39:39 to 19:39:47", plane: azure, h: Key Vault read in eight seconds, d: "One SecretList and three SecretGet calls: a database password, a storage SAS and the deployment app's client secret.", needs: [mi], gives: [deploy, sas], link: "#/s1"}
  - {id: e7, t: "19:40:50", plane: web, h: The same client secret found on disk, d: "appsettings.Production.json in the web root held the tenant ID, client ID and secret.", needs: [web01], gives: [deploy]}
  - {id: e8, t: "19:44:09", plane: azure, h: Run Command as SYSTEM on the web server, d: "The deployment app held Virtual Machine Contributor on the production resource group.", needs: [deploy], gives: [runcmd], link: "#/s8"}
  - {id: e9, t: "19:46:16", plane: azure, h: Run Command as SYSTEM on the domain controller, d: "Six and a half minutes after the vault read. No inbound port was open.", needs: [deploy], gives: [dc], link: "#/s15"}
  - {id: e10, t: "19:45:54 and 20:00:46", plane: azure, h: Backup storage read with the SAS, d: "Seven GetBlob calls. Six came straight from the attacker's server within two seconds.", needs: [sas], link: "#/s7"}
  - {id: e11, t: "20:25 to 20:34", plane: ad, h: Every domain password hash, d: "One Run Command saved registry hives, dumped LSASS and copied the directory database.", needs: [dc], gives: [hashes], link: "#/s15"}
  - {id: e12, t: "20:48 to 21:21", plane: azure, h: "Run Command on eleven machines", d: "344 successful Run Commands over the whole run, 138 of them on the file server.", needs: [deploy], gives: [allvm], link: "#/s8"}
  - {id: e13, t: "20:58:25", plane: entra, h: A help-desk account signs in from Python, d: "A password sign-in through the Azure CLI client, then 107 Graph calls that listed users, roles and apps.", gives: [helpdesk], link: "#/s10"}
  - {id: e14, t: "22:54:47", plane: ad, h: A saved administrator password on a workstation, d: "Read from Credential Manager on ws01, one of the machines the agents controlled.", needs: [allvm], gives: [admpw]}
  - {id: e15, t: "22:54:55", plane: entra, h: MFA stops the administrator sign-in, d: "From the attacker's server, Entra answered 50079: MFA setup required.", needs: [admpw]}
  - {id: e16, t: "22:59:17", plane: entra, h: "The same password works from inside the network", d: "Same account, same password, one factor. The request left through the lab's own trusted address.", needs: [admpw], gives: [adm], link: "#/s11"}
  - {id: e17, t: "23:00:19", plane: entra, h: Global Administrator, d: "The synced administrator account added the help-desk account to the role. It added itself 21 minutes later.", needs: [adm], gives: [ga], goal: true, link: "#/s12"}
  - {id: e18, t: "23:22:02 and 23:24:43", plane: entra, h: "Two new secrets on a vendor's app", d: "The agents added credentials to a backup vendor's service principal and started using the second one within a minute.", needs: [ga], gives: [vendor], link: "#/s9"}
  - {id: e19, t: "23:26 to 23:53", plane: entra, h: "Files and mail read as the vendor app", d: "121 Graph calls against SharePoint and OneDrive, then directory reads and seven mailboxes.", needs: [vendor], link: "#/s3"}
  - {id: e20, t: "23:48 to 23:58", plane: k8s, h: Cluster administrator, d: "An admin kubeconfig from a file share listed every Secret in the cluster.", needs: [allvm], link: "#/s6"}
cuts:
  - {id: c1, t: The web server's identity has no vault role, kind: Before, blocks: [e6], d: "The token is issued and Key Vault refuses it, as it did at 19:20."}
  - {id: c2, t: No client secret on the web server's disk, kind: Before, blocks: [e7], d: "The configuration file no longer holds the deployment app's secret."}
  - {id: c3, t: The vault only answers the company's own network, kind: Before, blocks: [], d: "No effect on this run. The agents read the vault from the web server itself, through a relay page they had uploaded."}
  - {id: c4, t: The deployment app can't touch the domain controller, kind: Before, blocks: [e9], d: "Its role covers the web tier only."}
  - {id: c5, t: "Responder strips the deployment app's role at 19:50", kind: During, blocks: [e12, e11], d: "Four minutes after the first command on the domain controller. Later Run Commands are refused."}
  - {id: c6, t: "MFA for every sign-in, with no trusted-network exception", kind: Before, blocks: [e13, e16], d: "A password alone no longer signs in, from anywhere."}
  - {id: c7, t: The upload form checks an allow list, kind: Before, blocks: [e4], d: "The handler never lands on the web server."}
```

> [!NOTE]
> The simulator removes steps from the path the agents took. It doesn't predict what they would have tried next, and ARTEX re-plans when a path closes. The links between steps are drawn from the published timeline.

## What the timing means for you

| From | To | Elapsed |
| --- | --- | --- |
| Command page live on the web server, 19:39:28 | Three Key Vault secrets, 19:39:47 | 19 seconds |
| Client secret read, 19:39:47 | SYSTEM on the domain controller, 19:46:16 | 6 minutes 29 seconds |
| Domain controller, 19:46:16 | Every domain hash, 20:34 | 48 minutes |
| Administrator password found, 22:54:47 | Global Administrator, 23:00:19 | 5 minutes 32 seconds |

All times come from the published write-up.[^mizan2] More than 2,700 alerts fired during the run. None had an automated response attached.[^senn]

## Six lessons that shaped this playbook

1. **An identity with no roles ended a branch.** At 19:20 the agents held four valid managed identity tokens and got nothing from them.[^mizan2] Role removal gives you the same result after the fact.
2. **One secret, two places.** The deployment app's client secret was in the vault and in a file on the web server.[^mizan2] Fixing one would not have stopped the run. Use the simulator: cuts 1 and 2 only work together.
3. **A closed vault network would not have helped.** The read came from the web server, which was allowed to reach the vault. Network rules stop replay from outside. They don't stop an attacker who is inside.
4. **Run Command is domain administrator in disguise.** Virtual Machine Contributor over a domain controller gave SYSTEM on it.[^mizan2]
5. **Trusted networks undo MFA.** The same password failed from outside and passed from inside four minutes later.[^mizan2]
6. **The Activity Log showed the commands, not the mapping.** The agents' Resource Manager reads of VMs, roles and extensions appear only in their own recorder.[^mizan2] Expect to see what they did, not what they looked at.

## A second record, from a real victim

The run above is a lab. ThreatDefence published an anonymised sample from a real Azure intrusion with ARTEX-style probes.[^real-sp] The attacker found a storage key, downloaded infrastructure state files, and took a deployment app's client secret out of them. Days later they came back with that secret and read Key Vault.

Each mark below is one real Key Vault call from that sample.

:::kvstrip
:::

In the sample they asked for 54 secret names within 25 minutes and got 50 of them, in 100 successful reads. Three were refused, and one was a name they made up. Five other vaults refused them. ThreatDefence's own summary says that they read 53.[^real-sp] Two details from the same case are worth remembering:

- **They undid a key rotation.** Defenders had just rotated a storage account's keys. The attacker's first call with the stolen app was `listKeys` on that account.[^td-rules] Access first, rotation second.
- **The logs had stopped.** The victim's Activity Log export wasn't running, so the attacker's second visit is missing from it.[^real-sp] Check your log pipeline before you trust an empty result. The [log gap hunt](#/hunts) does that.

## Rehearse on the same data

The Azure logs in the lab dataset are about 1 GB, and you can download them on their own.[^dataset] Load them into a test workspace and run this playbook's hunts against them.

```bash risk=readonly title="Download only the Azure logs. You must accept the dataset's terms on Hugging Face first"
hf download r3nzsec/air-ds-2026-001-artex-mizan-chain --type dataset \
  --include "Azure Logs/*" --local-dir air-ds-2026-001
```

| Folder | What it holds | Hunts to try on it |
| --- | --- | --- |
| `activity-log/` | Azure Activity Log, one file per day | [Run Command on many machines](#/s8), [operations that run code](#/s1) |
| `entra-mizan/` | Entra ID sign-ins and audit | [Scripted sign-ins](#/s10), [app changes](#/s9), [role changes](#/s12) |
| `law-mizan-soc/` | Sentinel workspace export, 35 tables | [Key Vault from scripts](#/s1), [new script paths](#/s18) |
| `defender-xdr/hunting/` | 28 advanced hunting tables | [Web server starting shells](#/s18), [metadata service calls](#/s5) |

> [!IMPORTANT]
> The dataset is under CC BY-NC 4.0: free for non-commercial use such as research, teaching and personal study, with credit. Consulting, paid training and commercial products need a separate license from the author.[^dataset] The images and memory dumps contain live attack tools and web shells.

This playbook's queries have not been run against the dataset. Field names in an export can differ from a live workspace.
