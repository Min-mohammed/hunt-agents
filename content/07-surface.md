---
id: surface
path: /playbook/what-they-compromise
title: "Attack surface: what they go after in Azure"
nav: Attack surface
also: What they go after
group: Learn how they attack
desc: Eighteen targets. What they take from each one, who has seen it happen, and where to look and what to shut.
---

Each entry is something an ARTEX operator, or a closely matching AI-driven actor, was reported to take or attempt. Open one to see what was taken, who reported it and which page contains it. To go the other way, from a product to the ways in, with the logs and the cut for each, see [Attacks by product](#/products).

```targets
groups:
  - name: Identities
    items:
      - {t: Managed identities, icon: tag, take: "Tokens from the metadata service, for every Azure service the identity can reach", who: "In the lab run, tokens for four services inside a minute.[^mizan2] Microsoft lists cloud metadata queries among ARTEX behaviors.[^ms-artex]", s: [s1, s5], life: "About 24 hours, and nobody can recall it"}
      - {t: App registrations and service principals, icon: app, take: "Client secrets found in code, state files and vaults, then new secrets added to other apps", who: "Microsoft, Todyl and SANS.[^ms-secrets][^todyl][^sans]", s: [s2, s9], life: "Until the secret is removed"}
      - {t: Vendor and partner apps, icon: building, take: "One supplier's app identity, used against every customer that trusted it", who: "Storm-0940 tried more than 2,250 tenants.[^sans] Todyl saw one app sweep 15 client tenants in ten-second loops.[^todyl]", s: [s3], life: "Until you disable it in your tenant"}
      - {t: User accounts and sessions, icon: user, take: "Passwords by spray, replayed refresh tokens and session tokens", who: "Microsoft, Todyl and the lab run.[^ms-storm0940][^todyl][^mizan2]", s: [s10, s11], life: "90 days for a refresh token, renewed each time it is used"}
      - {t: Directory roles, icon: crown, take: "Global Administrator, granted by a compromised app or admin to itself", who: "Seen by Microsoft in customer tenants and repeated in the lab run.[^ms-storm0940][^mizan2]", s: [s12], life: "Until removed"}
  - name: Secrets and data
    items:
      - {t: Key Vault, icon: vault, take: "Every secret the identity can read, across several vaults", who: "Bulk reads in the Storm-0940 case.[^ms-storm0940] About 50 secrets in 25 minutes in a real intrusion.[^real-sp]", s: [s1, s2], life: "Until each secret is changed at its source"}
      - {t: Storage accounts, icon: db, take: "Account keys, SAS tokens, blobs, and write access tested with a throwaway blob", who: "Google and Microsoft.[^gtig][^ms-secrets]", s: [s7], life: "Keys never expire on their own"}
      - {t: Infrastructure state files, icon: file, take: "Terraform state in blob storage, which holds deployment secrets in clear text", who: "Gave the attacker deployment secrets in a real Azure intrusion.[^real-sp]", s: [s7, s2], life: "As long as the secrets inside"}
      - {t: SQL and other databases, icon: db, take: "Firewall rules opened to the attacker, connection strings reused", who: "Firewall rules added in a real intrusion.[^td-rules] Firewall rule reads reported by Microsoft.[^ms-secrets]", s: [s14], life: "Until the rule and the login are gone"}
      - {t: "Files, mail and chat", icon: file, take: "SharePoint files found by wildcard search, and mailbox items", who: "Todyl counted about 81 files and 2,279 mailbox items.[^todyl]", s: [s2, s11], life: "Not recoverable once copied"}
  - name: Compute
    items:
      - {t: Virtual machines, icon: vm, take: "SYSTEM or root through Run Command and extensions, then tokens and hashes", who: "344 Run Commands on eleven machines in the lab.[^mizan2] Six machines in a real case.[^td-rules]", s: [s1, s8], life: "Until the identity loses the right"}
      - {t: App Service and Functions, icon: app, take: "Publishing credentials, app settings, commands through Kudu, web shells", who: "Google and Microsoft.[^gtig][^ms-secrets]", s: [s4, s18], life: "Until credentials are reset"}
      - {t: Kubernetes, icon: k8s, take: "Cluster credentials through Resource Manager, service account tokens, attacker pods", who: "Microsoft saw the attacker go after AKS user credentials.[^ms-secrets] Eye Security saw attacker pods.[^eye]", s: [s6, s20], life: "Admin certificates live until rotated"}
      - {t: AI and machine learning services, icon: brain, take: "Service keys, model deployments, datastore credentials", who: "Microsoft and Todyl.[^ms-secrets][^todyl]", s: [s13], life: "Until both keys are regenerated"}
  - name: Control plane and pipelines
    items:
      - {t: "Roles, network rules and policy", icon: gear, take: "A map of what an identity can create, new role assignments, firewall and SSH rules", who: "Google saw an 8-second sweep of 11 resource types.[^gtig] A real case added network rules for the attacker.[^td-rules]", s: [s8, s14], life: "Until removed"}
      - {t: Azure DevOps and pipelines, icon: branch, take: "Secrets in repositories, a federated deployment identity, replayed user sessions", who: "Todyl and Microsoft.[^todyl][^ms-secrets]", s: [s16], life: "Tokens in minutes, service connections until removed"}
      - {t: "Backups, locks and recovery", icon: vault, take: "Mass deletion of storage accounts and attempts to remove backup locks", who: "Storm-3168: more than 100 delete attempts in about seven minutes.[^storm3168]", s: [s17], life: "Deleted storage may be recoverable for 14 days"}
  - name: The bridge to on-premises
    items:
      - {t: Domain controllers in Azure, icon: server, take: "Every password hash, through Run Command or DCSync, and the directory sync credentials", who: "Google saw DCSync take the krbtgt key and sync credentials.[^gtig] The lab run took the hashes through Azure.[^mizan2]", s: [s15], life: "Until krbtgt is reset twice"}
```

## How the pieces connect

Most reported intrusions are the same loop, run several times:

1. **Get one identity.** A leaked client secret, a vendor's app, a sprayed password or a flaw in a web app.
2. **Ask what it can do.** List subscriptions, dry-run deployments, write and delete a test blob, request a token for every API.
3. **Turn it into more credentials.** Vault secrets, storage keys, publishing profiles, kubeconfigs, state files, managed identity tokens.
4. **Go back to step 2 with each new credential**, in parallel.
5. **Make access last.** New client secrets, directory roles, web shells, tunnels, local administrators.
6. **Take data, or destroy it.**

Containment works when it breaks step 4. That means every credential collected in step 3 has to stop working in the same window. The list on the page [The first 15 minutes](#/first15) is built from that idea.

## What is not in the public record

- No public report describes ARTEX stealing browser cookies or Primary Refresh Tokens from a device. Session token replay against Azure DevOps has been reported.[^todyl] [Scenario 11](#/s11) covers both.
- Microsoft's Storm-3168 post doesn't name ARTEX.[^storm3168] It is here because it shows the same machine-paced style ending in destruction.
- No public report that we know of shows ARTEX inside Azure Data Factory. Microsoft's guidance for these attacks names it as something to check.[^ms-contain-learn] [Scenario 22](#/s22) covers it.
- Attribution changes. Read the linked report before you name an actor to a client.
