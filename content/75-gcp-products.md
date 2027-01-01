---
id: gcp-products
path: /google-cloud/products
title: Attacks by Google Cloud product
nav: Attacks by product
group: Learn how they attack
env: gcp
slot: products
desc: Pick a product, such as Cloud Storage or Compute Engine. See how an attacker gets in, what it leaves in the logs, and how to stop it.
---

Pick a product. You get each way in, what it leaves in the logs, and links to the full scenario, the hunts and the cut. It describes the method and the signal, so that you recognize it. It isn't a set of commands to run.

Each way in starts with a label that says where it was seen. [What the labels mean](#/gcp-surface/how-to-read-the-evidence). No public report describes ARTEX in Google Cloud.

> [!WARNING]
> Where it says **needs data access logs**, an empty answer means nothing until you've checked that those logs are on. They are off by default, except in BigQuery.[^gcp-r-audit]

```products
groups:
  - name: Compute
    items:
      - prod: Compute Engine
        icon: vm
        want: "A shell on a machine in your network, and the token of the account that the machine runs as."
        paths:
          - t: An SSH key goes into the metadata
            how: "**Seen, cloud not named.** Whoever may change a project's metadata can add an SSH key for every machine in it. Machines that use OS Login, or that block project keys, ignore it.[^gcp-r-ssh] One attacker added keys for a whole environment.[^gcp-r-llmjack]"
            see: "`setCommonInstanceMetadata` for the project or `instances.setMetadata` for one machine. The log says that the metadata changed. The new values are left out.[^gcp-r-compute-log]"
            mitre: [T1098.004, T1021.004]
            scenario: gs4
            hunts: [gcp-machine-access]
          - t: A startup script runs as root
            how: "**Not reported.** The same right sets a script that Linux machines run as root when they start, except those that have a startup script of their own.[^gcp-r-startup] A restart is all it takes. It's the closest thing to Run Command in Azure."
            see: "The same metadata change, then a restart of the machine."
            mitre: [T1037, T1651]
            scenario: gs4
            hunts: [gcp-machine-access]
          - t: The token from the metadata server
            how: "**Carried over.** Any program on the machine can ask for the account's token. ARTEX did this in AWS.[^aws-artex] Microsoft saw it ask a metadata service for role credentials through a web flaw, and doesn't name the cloud.[^ms-artex] In Google Cloud the request needs a special header, so the attacker has to run code or control the whole request.[^gcp-r-metadata]"
            see: "Nothing when it's taken. Later, the machine's account appears from an address outside."
            mitre: [T1552.005, T1550.001]
            scenario: gs2
            hunts: [gcp-new-address, gcp-burst]
          - t: A new machine reads copies of your disks
            how: "**Carried over.** In AWS, ARTEX started small jump hosts. It also set up short-lived machines without keys that mounted copies of disks, possibly to take the data.[^gtig]"
            see: "`disks.createSnapshot` or `snapshots.insert` many times in a row, then `instances.insert`. A disk cloned straight from another disk shows as `disks.insert` only.[^gcp-r-clone]"
            mitre: [T1578.001, T1578.002]
            scenario: gs5
            hunts: [gcp-new-machine]
        contain: gs4
      - prod: "Cloud Run and functions"
        icon: app
        want: "Your app's account and settings, or a place to run their own code under your name."
        paths:
          - t: A flaw in the app gives away its token
            how: "**Carried over.** Code that runs in the container can ask the metadata server for the service's token, just as on a machine.[^gcp-r-run] A service without an account of its own runs as the project's default account, which may be Editor.[^gcp-r-run]"
            see: "The service's account from an address outside Google. Secrets in environment variables leave no trace when they're read."
            mitre: [T1190, T1552.005]
            scenario: gs2
            hunts: [gcp-new-address, gcp-secrets]
          - t: The attacker deploys a service of their own
            how: "**Seen in Google Cloud.** In the April 2026 case the attacker built images in the victim's own registry, ran them on Cloud Run, and opened them to everyone.[^gcp-r-tracker]"
            see: "`CreateRepository`, `CreateService`, then either `SetIamPolicy` with `allUsers`, or a service change that turns the invoker IAM check off (`--no-invoker-iam-check`).[^gcp-r-run-public]"
            mitre: [T1648, T1610]
            scenario: gs8
            hunts: [gcp-deploy, gcp-public]
        contain: gs8
      - prod: Google Kubernetes Engine
        icon: k8s
        want: "Tokens of every workload, secrets in the cluster, and a foothold that returns with each new pod."
        paths:
          - t: From one pod to the build account
            how: "**Seen in Google Cloud.** UNC4899 changed the build system's Kubernetes resources so that they wrote service account tokens to the log, and picked up one with strong rights.[^gcp-r-horizons]"
            see: "Changes to workloads by an account that isn't your pipeline, then `pods.exec` by a build account."
            mitre: [T1609, T1528]
            scenario: gs7
            hunts: [gcp-cluster]
          - t: A pod takes the token of its machine
            how: "**Not reported.** Without Workload Identity Federation for GKE, the pods on a machine share its account.[^gcp-r-gke] Pods on the host's network get around the protection as well.[^gcp-r-gke]"
            see: "The node's account used from an address outside the cluster."
            mitre: [T1552.005, T1611]
            scenario: gs7
            hunts: [gcp-cluster, gcp-new-address]
        contain: gs7
      - prod: Cloud Build
        icon: branch
        want: "A build that runs any command, as an account that may deploy."
        paths:
          - t: A build runs as a stronger account
            how: "**Not reported.** Someone who may start builds can use the rights of the account behind them. Google warns about it.[^gcp-r-sabest] Depending on your settings that's the project's default account.[^gcp-r-build]"
            see: "`CreateBuild` by an account that isn't your pipeline."
            mitre: [T1648, T1548.005]
            scenario: gs3
            hunts: [gcp-deploy]
        contain: gs3
  - name: Secrets and data
    items:
      - prod: Secret Manager
        icon: vault
        want: "Every password, key and certificate that the account may read."
        paths:
          - t: An account reads everything it can
            how: "**Seen, cloud not named.** In one case, borrowed service accounts took infrastructure credentials, database passwords and API keys from the secret managers.[^gcp-r-llmjack] In Azure, the group Storm-0940, which used ARTEX, read secrets at scale from several Key Vaults.[^ms-storm0940]"
            see: "`AccessSecretVersion` for many secrets in a minute. **Needs data access logs.**[^gcp-r-secret-log]"
            mitre: [T1555.006]
            scenario: gs3
            hunts: [gcp-secrets, gcp-act-as]
        contain: gs3
      - prod: Cloud Storage
        icon: db
        want: "Backups, exports and state files with secrets in clear text."
        paths:
          - t: Public buckets are read without an account
            how: "**Carried over.** Every ARTEX session that Datadog reviewed in AWS began with reads of storage that needed no key.[^dd-artex]"
            see: "Nothing. Google never writes reads of public files to the audit log.[^gcp-r-storage-log] Only the bucket's own usage logs show them."
            mitre: [T1530, T1619]
            scenario: gs9
            hunts: [gcp-public]
          - t: A state file gives away the next secret
            how: "**Carried over.** Terraform keeps its state in a bucket, with secrets in clear text. In a real Azure intrusion, such a file gave the attacker a deployment app's client secret.[^real-sp]"
            see: "`storage.objects.get` for a `.tfstate` file from an address outside. **Needs data access logs.**"
            mitre: [T1552.001, T1530]
            scenario: gs9
            hunts: [gcp-buckets]
          - t: A signed address or a storage key outlives the cut
            how: "**Not reported.** A signed address opens a file without any sign-in, for up to 7 days with today's V4 signing.[^gcp-r-signed] For the older V2, Google only advises a week at most.[^gcp-r-signedv2] An HMAC key, made for tools that expect AWS, works until someone deletes it.[^gcp-r-hmac]"
            see: "`storage.hmacKeys.create`. Signing with a key that the attacker holds leaves nothing."
            mitre: [T1098.001, T1550.001]
            scenario: gs9
            hunts: [gcp-way-back, gcp-buckets]
        contain: gs9
      - prod: BigQuery
        icon: db
        want: "Customer data, and tables that hold passwords or settings."
        paths:
          - t: Queries look for credentials
            how: "**Seen in Google Cloud.** The April 2026 attacker ran queries to find tables with environment variables and credentials.[^gcp-r-tracker]"
            see: "Queries on `INFORMATION_SCHEMA`, or with words such as password. BigQuery logs its queries by itself.[^gcp-r-audit]"
            mitre: [T1213.006, T1552]
            scenario: gs8
            hunts: [gcp-database]
        contain: gs8
      - prod: Cloud SQL
        icon: db
        want: "The application's own data, and the power to change it."
        paths:
          - t: A stolen password through Google's own proxy
            how: "**Seen in Google Cloud.** UNC4899 found database passwords in a pod's environment variables, connected with the Cloud SQL Auth Proxy, and reset passwords and sign-in codes of customers.[^gcp-r-horizons]"
            see: "`cloudsql.instances.connect` by an account that never did so. What was typed in the database isn't in the audit log unless you turned on database auditing."
            mitre: [T1213.006, T1565.001]
            scenario: gs7
            hunts: [gcp-database]
          - t: The whole database is copied to a bucket
            how: "**Not reported.** One call exports a database to a bucket, and another makes a second instance of it."
            see: "`cloudsql.instances.clone` always. `cloudsql.instances.export` and a changed user password only with data access logs.[^gcp-r-sql-log]"
            mitre: [T1537, T1213.006]
            scenario: gs9
            hunts: [gcp-database]
        contain: gs7
      - prod: "Gemini and Vertex AI"
        icon: brain
        want: "Paid use of models and graphics processors, for themselves or to sell."
        paths:
          - t: A stolen API key
            how: "**Carried over.** Amazon read in the agents' own records that ARTEX campaigns ran on stolen AI keys.[^aws-ti-artex] A key without limits opens every API that takes such keys.[^gcp-r-apikeys] The Gemini API now refuses ordinary keys without limits. It opens for a key whose limits allow it, and for one bound to a service account.[^gcp-r-geminikey]"
            see: "The usage page of the Gemini API. An ordinary key has no account, so the hunts by account miss it. A key bound to a service account acts as that account.[^gcp-r-geminikey]"
            mitre: [T1552.001, T1496.004]
            scenario: gs10
            hunts: [gcp-ai]
          - t: AI is switched on in a project that never used it
            how: "**Seen in Google Cloud.** In the April 2026 case the attacker enabled the services, asked for more quota and started machines with 48 processors.[^gcp-r-tracker]"
            see: "`EnableService` for `aiplatform` or `generativelanguage`, then a quota request."
            mitre: [T1496.004, T1578.002]
            scenario: gs10
            hunts: [gcp-ai, gcp-new-machine]
        contain: gs10
  - name: Identities
    items:
      - prod: Service accounts and keys
        icon: key
        want: "An identity without a second factor that works from anywhere."
        paths:
          - t: A leaked key is used
            how: "**Seen, cloud not named.** Mandiant saw a stolen service account key with broad rights on a project as the way in.[^gcp-r-llmjack] In AWS, leaked keys open nearly half of the ARTEX cases.[^aws-artex]"
            see: "The account from a new address, with the key's ID under `serviceAccountKeyName`. Compute Engine and App Engine leave the ID out.[^gcp-r-actas]"
            mitre: [T1552.001, T1078.004]
            scenario: gs1
            hunts: [gcp-new-address, gcp-burst]
          - t: One account acts as another
            how: "**Seen, cloud not named.** The right to make tokens for a stronger account is as good as its key.[^gcp-r-llmjack]"
            see: "`GenerateAccessToken`, which **needs data access logs**. Most calls that follow name both accounts. Kubernetes Engine and App Engine don't say who was behind it.[^gcp-r-actas]"
            mitre: [T1548.005, T1550.001]
            scenario: gs3
            hunts: [gcp-act-as]
          - t: A new account or key as a way back
            how: "**Seen in Google Cloud.** A new service account with the Editor role, and its key, in the April 2026 case.[^gcp-r-tracker]"
            see: "`CreateServiceAccount`, `SetIamPolicy`, `CreateServiceAccountKey`, within minutes. Always logged."
            mitre: [T1136.003, T1098.001, T1098.003]
            scenario: gs11
            hunts: [gcp-way-back]
        contain: gs1
      - prod: "People, Cloud Shell and gcloud"
        icon: user
        want: "A developer's saved sign-in, which already passed the second factor."
        paths:
          - t: The saved sign-in is copied from a laptop
            how: "**Seen in Google Cloud.** UNC4899 most likely reached the cloud with sessions and credentials on a developer's workstation.[^gcp-r-horizons]"
            see: "The same person from a new address, often with a new tool."
            mitre: [T1539, T1528, T1078.004]
            scenario: gs6
            hunts: [gcp-new-login]
        contain: gs6
      - prod: Workload Identity Federation
        icon: id
        want: "Trust that you gave to an outside system, such as GitHub."
        paths:
          - t: A rule that trusts too many
            how: "**Not reported.** GitHub signs tokens for all its customers with one address. A rule that checks only that address, and not your organization, accepts tokens from any GitHub repository.[^gcp-r-wif] If you gave roles to the whole pool, that lets anybody on GitHub in. Google now says the rule must limit tokens to your own organization.[^gcp-r-wif-pipe]"
            see: "A caller named by an outside subject and no e-mail address, or a service account whose log shows an outside subject in the delegation details.[^gcp-r-wif-logs] The exchange itself **needs data access logs** for the Security Token Service.[^gcp-r-wif]"
            mitre: [T1199, T1550.001]
            scenario: gs8
            hunts: [gcp-act-as, gcp-way-back]
        contain: gs8
  - name: Control and recovery
    items:
      - prod: "Projects, folders and roles"
        icon: gear
        want: "Owner, for an account that you won't look at."
        paths:
          - t: Everything is tried at once
            how: "**Carried over.** ARTEX made 27 calls in 23 seconds to learn what an AWS key could do.[^gtig]"
            see: "One account, many services, many refusals. Refused reads show up only with data access logs."
            mitre: [T1580, T1087.004]
            scenario: gs1
            hunts: [gcp-burst]
          - t: An outside address becomes owner
            how: "**Seen in Google Cloud.** Tried in the April 2026 case.[^gcp-r-tracker]"
            see: "`SetIamPolicy` with `roles/owner`, or `InsertProjectOwnershipInvite`, which sends an invitation."
            mitre: [T1098.003]
            scenario: gs11
            hunts: [gcp-way-back]
        contain: gs11
      - prod: "Cloud Logging and backups"
        icon: shield
        want: "Your sight, and your way back."
        paths:
          - t: The export is removed before the damage
            how: "**Carried over.** AWS lists stopped logging among what it sees.[^aws-artex] In Google Cloud nobody can turn off the log of changes.[^gcp-r-audit] The export to your own tools can be removed."
            see: "`DeleteSink` or `UpdateSink`, and then silence in Sentinel. The project itself still has the log, for 400 days.[^gcp-r-retention]"
            mitre: [T1685.002]
            scenario: gs12
            hunts: [gcp-destroy]
          - t: Deletions in a row
            how: "**Carried over**, from an Azure case that Microsoft doesn't tie to ARTEX.[^storm3168]"
            see: "Many `delete` calls in minutes, or one `DeleteProject`. Deleted files show only with data access logs.[^gcp-r-storage-log]"
            mitre: [T1485, T1490]
            scenario: gs12
            hunts: [gcp-destroy]
        contain: gs12
```
