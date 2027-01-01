---
id: gcp-surface
path: /google-cloud/what-they-compromise
title: "Attack surface: what they go after in Google Cloud"
nav: Attack surface
also: What they go after
group: Learn how they attack
env: gcp
slot: surface
desc: Sixteen targets. What they take from each one, where that was seen, and which attack explains it.
---

Open an entry to see what an attacker takes from it and how we know. To start from a product instead, see [Attacks by product](#/gcp-products).

> [!IMPORTANT]
> **No public report describes ARTEX in Google Cloud.** We searched again on 26 December 2026 and read Google, Microsoft, Amazon, the FBI, Wiz, Datadog and Check Point. What does exist is Google's own reporting on real intrusions there by other attackers, some of them with AI agents. These pages keep the two apart.

## How to read the evidence

| Label | What it means |
| --- | --- |
| **Seen in Google Cloud.** | Google or Mandiant reported it in a real Google Cloud intrusion. The attacker is named where they named one. It wasn't ARTEX |
| **Seen, cloud not named.** | Google or Mandiant reported it and didn't say which cloud. The method exists in Google Cloud |
| **Carried over.** | ARTEX was reported to do this in AWS or Azure. We show the same move in Google Cloud. Nobody has reported it there |
| **Not reported.** | The product allows it. We know of no public case |

> [!WARNING]
> **The hunts haven't run in a real Google Cloud project.** Each one ran on Microsoft's Kusto emulator against made-up logs, with an attack hidden among ordinary work. The Logs Explorer filters weren't run at all. They follow Google's documentation. Try both on your own logs before you rely on an empty answer.

## The real cases

| Case | What happened | Tool |
| --- | --- | --- |
| April 2026, investigated by Mandiant[^gcp-r-tracker] | An exposed GitHub token led into a Google Cloud project. The attacker put AI tools on public Cloud Run services, searched BigQuery for passwords, made an Editor account with a key, and tried to give the project to an outside address | LiteLLM and the Manus agent framework, installed by the attacker |
| 2025, UNC4899, which Google links to North Korea with moderate confidence[^gcp-r-horizons] | From a developer's laptop into Google Cloud, through Kubernetes and a build account to Cloud SQL. Several million dollars in cryptocurrency were stolen | Google's report names no attack framework |
| 2026, several cases of stolen AI capacity, investigated by Mandiant[^gcp-r-llmjack] | Stolen service account keys and tokens, borrowed accounts, SSH keys in machine metadata, and AI services switched on at the victim's cost. The report covers several clouds and often doesn't say which | LLM gateways, and in one case Manus |

## The targets

```targets
groups:
  - name: Identities
    items:
      - {t: Service account keys, icon: key, take: "A downloaded file that signs in as the account from anywhere", who: "**Seen, cloud not named.** Mandiant names stolen service account keys among the main ways in.[^gcp-r-llmjack] ARTEX starts from the same kind of key in AWS.[^aws-artex]", s: [gs1], life: "Until someone turns the key off"}
      - {t: Service account tokens, icon: tag, take: "A token from a machine, a container or a build, good for everything its account may do", who: "**Seen in Google Cloud.** UNC4899 took a build account's token out of a Kubernetes cluster and used it to get into a privileged pod.[^gcp-r-horizons] The report doesn't call it a Google access token.", s: [gs2, gs7], life: "About an hour, and nobody can recall it"}
      - {t: "Rights to act as another account", icon: id, take: "Fresh tokens for a stronger account, without its key", who: "**Seen, cloud not named.** One attacker made tokens for stronger service accounts this way, and took infrastructure credentials, database passwords and API keys from the secret managers.[^gcp-r-llmjack]", s: [gs3], life: "Until the right is removed"}
      - {t: "People and their gcloud sign-ins", icon: user, take: "The saved sign-in on a developer's laptop", who: "**Seen in Google Cloud.** UNC4899 most likely used what was signed in on a developer's workstation.[^gcp-r-horizons]", s: [gs6], life: "Until gcloud is removed from the person's connected apps"}
      - {t: "Project roles and owners", icon: crown, take: "Editor for a new account, Owner for an address outside the company", who: "**Seen in Google Cloud.** Both in the April 2026 case. The second is reported as an attempt.[^gcp-r-tracker]", s: [gs11], life: "Until removed"}
  - name: Secrets and data
    items:
      - {t: Secret Manager, icon: vault, take: "Every secret the account may read", who: "**Seen, cloud not named.** Taken with borrowed accounts.[^gcp-r-llmjack]", s: [gs2, gs3], life: "Until each secret is changed where it's used"}
      - {t: Cloud Storage, icon: db, take: "Files, backups, Terraform state, and signed addresses that open them later", who: "**Carried over.** ARTEX sent requests to storage in AWS without any key[^dd-artex] and tested storage in Azure by writing and deleting a file.[^gtig]", s: [gs9], life: "Signed addresses up to 7 days, storage keys until deleted"}
      - {t: BigQuery, icon: db, take: "Tables that hold passwords, keys and settings", who: "**Seen in Google Cloud.** Searched for tables with credentials in the April 2026 case.[^gcp-r-tracker]", s: [gs8], life: "Not recoverable once copied"}
      - {t: Cloud SQL, icon: db, take: "Customer records, and changed passwords and sign-in codes in the application's own tables", who: "**Seen in Google Cloud.** UNC4899 reached the production database through the Cloud SQL Auth Proxy.[^gcp-r-horizons]", s: [gs7], life: "Until the database password is changed"}
  - name: Compute
    items:
      - {t: Compute Engine machines, icon: vm, take: "A shell through SSH keys in the metadata, then the machine's token", who: "**Seen, cloud not named.** SSH keys for a whole environment were put into instance metadata.[^gcp-r-llmjack]", s: [gs4], life: "Until the key is out of the metadata and off the machine"}
      - {t: "Snapshots and new machines", icon: server, take: "Copies of your disks, read on a machine the attacker starts", who: "**Carried over.** ARTEX prepared this in AWS, with 17 snapshots.[^gtig]", s: [gs5], life: "Until the machine and the copies are gone"}
      - {t: Google Kubernetes Engine, icon: k8s, take: "A shell in a pod, service account tokens, changed deployments", who: "**Seen in Google Cloud.** UNC4899.[^gcp-r-horizons]", s: [gs7], life: "Changed deployments come back with every new pod"}
      - {t: "Cloud Run, functions and builds", icon: app, take: "A place to run their own code as your account", who: "**Seen in Google Cloud.** Public Cloud Run services in the April 2026 case.[^gcp-r-tracker]", s: [gs8, gs3], life: "Until the service is removed"}
      - {t: "Gemini and Vertex AI", icon: brain, take: "Models and graphics processors, paid by you", who: "**Seen in Google Cloud.** AI services switched on and quota raised in the April 2026 case.[^gcp-r-tracker] In other cases, cloud not named, more than 100,000 dollars in one day.[^gcp-r-llmjack]", s: [gs10], life: "Until keys and accounts are cut"}
  - name: Control and recovery
    items:
      - {t: "GitHub and other pipelines", icon: branch, take: "A token that reaches code, workflows and from there the cloud", who: "**Seen in Google Cloud.** The way in for the April 2026 case.[^gcp-r-tracker]", s: [gs8], life: "Until the token is revoked"}
      - {t: "Logs, backups and whole projects", icon: vault, take: "The export of your logs, then buckets, databases and keys", who: "**Carried over.** AWS lists stopped logging among the behavior it sees.[^aws-artex] The mass deletion comes from an Azure case that isn't tied to ARTEX.[^storm3168]", s: [gs12], life: "Deleted buckets can be restored for 7 days by default"}
```

## What is different from AWS and Azure

An engineer who knows the other two clouds will get these wrong first.

- **A plain web flaw doesn't reach the metadata server.** Google's server refuses every request without the header `Metadata-Flavor: Google`.[^gcp-r-metadata] The XML trick that ARTEX was seen using can't set a header.[^fbi] Running code on the machine can. [Scenario 2](#/gs2)
- **Tokens are short and can't be recalled.** One hour by default, up to twelve if your organization allows it. Turning the account off makes Google refuse them.[^gcp-creds]
- **Much of what happens to your data isn't logged.** Changes to settings and resources always are. Reading secrets, files and most other data is logged only if you turned on data access logs. So is much of the writing and deleting, such as files in buckets and database users. BigQuery is the exception.[^gcp-r-audit][^gcp-r-storage-log][^gcp-r-sql-log]
- **Reads of public files are never logged**, whatever you turn on.[^gcp-r-storage-log]
- **Rights come down from above.** A role on the organization or a folder reaches every project below it, and a project's own list doesn't show it.

## How the pieces connect

1. **Get one identity.** A key in a repository, a token from a flawed web app, a signed-in laptop.
2. **Ask what it can do.** Projects, roles, buckets, secrets, in a burst with many refusals.
3. **Turn it into a stronger one.** Act as another account, deploy code as it, or read its key from a bucket.
4. **Go back to step 2** with each new account.
5. **Make it last.** New accounts, keys, outside owners, SSH keys.
6. **Take data, run AI at your cost, or delete.**

Containment has to break step 4. Cut every account from steps 1 and 3 in the same window, or the next one carries on. [G6](#/g6) does it for a whole project.

## All scenarios

:::scenariotable gcp
:::
