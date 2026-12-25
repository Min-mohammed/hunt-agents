---
id: products
path: /playbook/by-product
title: Attacks by Azure product
nav: Attacks by product
group: Understand the attacker
desc: Pick the product a customer is asking about and see how ARTEX gets into it, what it leaves in the logs, and where to hunt and cut.
---

When a customer asks "how are they getting into our Function Apps?", start here. Pick the product and you get each way in, what it leaves in the logs, and a link straight to the full walkthrough, the hunt and the containment.

Each way in is written to be recognised, not run: the technique and the signal, not a payload. For the attack end to end, follow its scenario. For the whole target list with who reported each, see [What they compromise](#/surface).

```products
groups:
  - name: Compute
    items:
      - prod: App Service (Web Apps)
        icon: web
        want: "Code running as your app, every app setting and connection string, and the app's managed-identity token — often with no Entra sign-in at all."
        paths:
          - t: Publishing credentials open the Kudu admin site
            how: "Every app has a second site at `<app>.scm.azurewebsites.net`, called Kudu, that runs commands and prints every setting. Any role that can call `publishxml` returns the deployment password in clear text, and it signs in there with basic authentication — no MFA, no Conditional Access, no user you can disable.[^app-basic][^app-kudu]"
            see: "A `Microsoft.Web/sites/publishxml/action` in the activity log, then a sign-in in `AppServiceAuditLogs` to the SCM host and `POST /api/command` in `AppServiceHTTPLogs`."
            mitre: [T1078.004, T1552, T1059]
            scenario: s4
            hunts: [publish-creds, kudu-logins, app-egress]
          - t: A web shell dropped in the site's own folder
            how: "An upload form or a deployment path leaves a script under `wwwroot`. It runs as the web-server account, on your own domain and certificate, and can read the app's configuration and ask for its identity token.[^gtig]"
            see: "A new executable file under the site root in `AppServiceFileAuditLogs`, then requests to it in `AppServiceHTTPLogs` that match none of your routes."
            mitre: [T1190, T1505.003, T1059.003]
            scenario: s18
            hunts: [webshell-appsvc, webshell-write, app-egress]
          - t: A web flaw reaches the app's identity token
            how: "SSRF or code execution in the app asks the local identity endpoint — `IDENTITY_ENDPOINT`, not the VM metadata address — for a token, then uses it against Key Vault, Storage or Resource Manager.[^app-mi]"
            see: "An `AADManagedIdentitySignInLogs` entry for the app, closely followed by the same identity calling a vault or storage account from a new address."
            mitre: [T1190, T1552.005, T1550.001]
            scenario: s5
            hunts: [ssrf-web, web-to-imds, machine-speed-web]
        contain: s4
      - prod: Function Apps
        icon: app
        want: "The same App Service machinery — Kudu, settings, a managed identity — plus function access keys that invoke your code over HTTP with nobody behind them."
        paths:
          - t: Function keys invoke the code directly
            how: "Host keys call any function; the master key (`_master`) also reaches the admin API. A role that can call `listkeys` on `Microsoft.Web/sites` returns them, and they ride in the `x-functions-key` header or a `?code=` value.[^func-keys][^func-keyhow]"
            see: "A `.../host/default/listkeys` action in the activity log, then requests in `FunctionAppLogs` that carry a key to functions which normally sit idle."
            mitre: [T1552, T1078.004]
            scenario: s4
            hunts: [list-keys, publish-creds]
          - t: Publishing credentials and Kudu
            how: "A function app carries the same `<app>.scm.azurewebsites.net` site. The deployment password opens it, where the attacker reads settings and pushes a new package with run-from-package.[^app-kudu][^app-package]"
            see: "The App Service signals: an `AppServiceAuditLogs` sign-in to the SCM host and a zip deploy in `AppServiceHTTPLogs`."
            mitre: [T1078.004, T1059]
            scenario: s4
            hunts: [kudu-logins, publish-creds]
          - t: The function's identity token
            how: "Code in the function reads `IDENTITY_ENDPOINT` with the `X-IDENTITY-HEADER` value and gets the app's managed-identity token, then reaches whatever that identity can.[^app-mi]"
            see: "An `AADManagedIdentitySignInLogs` sign-in for the function app, then that identity reading a vault or storage from a new address."
            mitre: [T1552.005, T1550.001]
            scenario: s5
            hunts: [web-to-imds, kv-reads]
        contain: s4
      - prod: Virtual machines
        icon: vm
        want: "SYSTEM or root on the host, then its managed-identity token, local secrets, and on a domain controller every password hash."
        paths:
          - t: Run Command runs code with no open port
            how: "A role with `virtualMachines/runCommand/action` — Virtual Machine Contributor and others — runs commands as SYSTEM or root through Resource Manager. No RDP, SSH or inbound port is needed.[^runcmd]"
            see: "A `Microsoft.Compute/virtualMachines/runCommand/action` in `AzureActivity`, often fanned across many machines in minutes — 344 Run Commands on eleven machines in the public lab run.[^mizan2]"
            mitre: [T1651, T1059]
            scenario: s1
            hunts: [run-fanout, vm-access, run-endpoint]
          - t: The host's identity token from the metadata service
            how: "Code on the VM asks the metadata service at `169.254.169.254` for a token. It answers for the whole machine, so any code on the box gets the same one.[^mi-token]"
            see: "An `AADManagedIdentitySignInLogs` sign-in for the VM's identity, then that identity used from an outside IP."
            mitre: [T1552.005, T1550.001]
            scenario: s1
            hunts: [imds-host, token-many-ips]
        contain: s1
      - prod: Kubernetes (AKS)
        icon: k8s
        want: "Cluster-admin through Resource Manager, the node and pod identities, and a foothold that outlives any single pod."
        paths:
          - t: Commands into a private cluster through Azure
            how: "`az aks command invoke` runs commands inside the cluster over the Azure API, even when the API server is private, for anyone who can call `command/action` or read the admin credential.[^aks-local]"
            see: "A `Microsoft.ContainerService/managedClusters/command/action` or `listClusterAdminCredential` in the activity log."
            mitre: [T1609, T1552]
            scenario: s6
            hunts: [aks-control, aks-audit]
          - t: A pod reaches the node or pod identity
            how: "A hacked pod asks the metadata service for the node's token, or reads its service-account token file and swaps it at Entra ID for the workload's token.[^aks-imds]"
            see: "Pod exec in the Kubernetes audit log, a managed-identity sign-in, then that identity used off-cluster."
            mitre: [T1610, T1528]
            scenario: s20
            hunts: [rogue-pods, mi-federated]
        contain: s6
  - name: Secrets and data
    items:
      - prod: Key Vault
        icon: vault
        want: "Every secret, key and certificate the stolen identity can read, across all your vaults, in seconds."
        paths:
          - t: A stolen identity reads the vault
            how: "A managed-identity or service-principal token that holds a vault role lists and reads secrets from the attacker's own machine. The vault cannot tell a stolen token from the real app.[^saf-app]"
            see: "A burst of `SecretGet` and `SecretList` in the vault audit log from one identity, usually from a new IP — 53 secrets in 25 minutes in one real intrusion.[^mizan2]"
            mitre: [T1552, T1555.006]
            scenario: s1
            hunts: [kv-reads, kv-bulk, kv-scripted]
        contain: s1
      - prod: Storage accounts
        icon: db
        want: "Account keys, SAS tokens and blobs — including Terraform state files that hold other secrets in clear text."
        paths:
          - t: Account keys and SAS hand over everything
            how: "A role that can call `listKeys` returns the account key, which signs any request and any SAS. Shared-key access needs no identity at all.[^st-keys]"
            see: "A `listKeys` action in the activity log, then blob reads; a throwaway blob written and deleted is ARTEX testing write access.[^gtig]"
            mitre: [T1552, T1530]
            scenario: s7
            hunts: [list-keys, blob-write-test, blob-bulk-read]
          - t: Deployment state files leak the next secret
            how: "Terraform state in blob storage holds deployment credentials in clear text, which were the way into one real Azure intrusion.[^real-sp]"
            see: "`GetBlob` on `*.tfstate` or a state container, often straight from the attacker's address."
            mitre: [T1552.001, T1619]
            scenario: s7
            hunts: [state-read, blob-bulk-read]
        contain: s7
      - prod: Azure SQL and databases
        icon: db
        want: "A firewall rule opened to the attacker, reused connection strings, and a database role that can run operating-system commands."
        paths:
          - t: A firewall rule is opened for the attacker
            how: "A stolen control-plane identity adds a firewall rule for the attacker's address, then signs in with a connection string found in app settings or a vault.[^td-rules]"
            see: "A `Microsoft.Sql/servers/firewallRules/write` in the activity log for a public address, then a sign-in from it."
            mitre: [T1562.007, T1213.006]
            scenario: s14
            hunts: [sql-firewall]
          - t: The database runs a shell
            how: "A database role that can run commands (xp_cmdshell and the like) turns a SQL foothold into code execution on the host.[^gtig]"
            see: "New or odd processes spawned by the database service account on the SQL host."
            mitre: [T1190, T1505.003]
            scenario: s19
            hunts: [db-shell]
        contain: s14
      - prod: AI and machine-learning services
        icon: brain
        want: "Service keys, model deployments and the datastore credentials behind them — and free use of your paid capacity."
        paths:
          - t: Service and datastore keys are listed
            how: "A stolen identity lists the keys for an Azure OpenAI or Machine Learning resource and the credentials of its attached datastores, then calls the models or reads the data.[^ms-secrets]"
            see: "`listKeys` on a `Microsoft.CognitiveServices` or `Microsoft.MachineLearningServices` resource, then a jump in model usage."
            mitre: [T1552, T1496.004]
            scenario: s13
            hunts: [ai-keys, ai-usage]
        contain: s13
  - name: Identity and apps
    items:
      - prod: Managed identities
        icon: tag
        want: "A password-free token for every Azure service the identity can reach — and it cannot be recalled once issued."
        paths:
          - t: A token is taken from the host and replayed
            how: "Any code on a VM, app or pod that holds a managed identity can ask the local endpoint for a token. It is only text, so it works from the attacker's machine until it expires.[^mi-token]"
            see: "A managed-identity sign-in, then the same identity calling resources from an unfamiliar IP; the token outlives the host it came from."
            mitre: [T1552.005, T1550.001]
            scenario: s1
            hunts: [imds-host, token-many-ips, hold-end]
          - t: A federated credential mints tokens from outside
            how: "A federated credential on the identity trusts an external token, such as a Kubernetes service account, so the attacker swaps one at Entra ID for the real token.[^aks-imds]"
            see: "A managed-identity sign-in that used a federated credential, with no source IP in the record."
            mitre: [T1528, T1550.001]
            scenario: s6
            hunts: [mi-federated]
        contain: s1
      - prod: Service principals and app registrations
        icon: app
        want: "A long-lived identity with roles across the tenant, and the right to add new secrets to it or to other apps."
        paths:
          - t: A leaked client secret is used directly
            how: "A client secret found in code, an app setting, a state file or a vault signs in as the app — a workload identity with no MFA and often broad roles.[^real-sp]"
            see: "A service-principal sign-in from a new IP or the Azure CLI client, then a sweep of what it can reach."
            mitre: [T1552.001, T1078.004]
            scenario: s2
            hunts: [sp-new-source, sp-fail-success, sp-many-resources]
          - t: The attacker adds its own credential
            how: "With rights over an app, the attacker adds a new client secret or certificate to it — or to a second app — for access that survives a password reset.[^perms-manage]"
            see: "An `Add service principal credentials` entry in the Entra audit log, close to a new role assignment."
            mitre: [T1098.001, T1098.003]
            scenario: s9
            hunts: [cred-and-role, app-self-change, foreign-apps]
        contain: s2
      - prod: User accounts and sessions
        icon: user
        want: "A foothold identity by password spray, or a replayed token or cookie that skips the password and the MFA prompt entirely."
        paths:
          - t: Password spray finds a weak account
            how: "A few common passwords are tried across many accounts from scripted clients, slow enough to stay under lockout.[^pb-spray]"
            see: "Many single failures across accounts from one client or address, then one success — often from the Azure CLI or a Python client."
            mitre: [T1110.003, T1078.004]
            scenario: s10
            hunts: [spray, spray-success, scripted-signin]
          - t: A stolen token or cookie is replayed
            how: "A refresh token or session cookie taken from a host is replayed from the attacker's machine, which skips the password and the MFA the user already passed.[^pb-token]"
            see: "A sign-in that reused a token from a new IP or device, or a new authentication method added right after."
            mitre: [T1539, T1550.004]
            scenario: s11
            hunts: [session-replay, device-code, new-methods]
        contain: s11
      - prod: Directory roles and Global Admin
        icon: crown
        want: "Global Administrator, and the Conditional Access and trust settings that would otherwise stop the rest of the attack."
        paths:
          - t: A compromised app or admin grants itself the role
            how: "An identity that can manage role assignments grants Global Administrator or a privileged directory role to itself or a fresh account.[^entra-roles]"
            see: "An `Add member to role` entry in the Entra audit log for a privileged role, outside any approval."
            mitre: [T1098.003, T1078.004]
            scenario: s12
            hunts: [elevate-access, one-factor-admin]
          - t: Conditional Access and trust are weakened
            how: "With directory control, the attacker edits Conditional Access, cross-tenant trust or authentication methods to keep its own access and lock others out.[^audit-ref]"
            see: "`Update conditional access policy` or trust-setting changes in the audit log that no one on the team made."
            mitre: [T1484, T1556]
            scenario: s12
            hunts: [trust-changes]
        contain: s12
  - name: Control plane and recovery
    items:
      - prod: Subscriptions and RBAC
        icon: gear
        want: "A map of what every identity can do, then new role assignments, open network rules and logging turned off to work unseen."
        paths:
          - t: The attacker maps and then grants access
            how: "A stolen identity reads role assignments and resources to learn what it can do, then assigns itself more or opens network rules — an 8-second sweep of eleven resources in one report.[^gtig]"
            see: "A burst of read calls, then `roleAssignments/write`, NSG or firewall changes, and sometimes diagnostic settings deleted.[^rbac-ts]"
            mitre: [T1580, T1098.003, T1562.007]
            scenario: s8
            hunts: [validate-sweep, rbac-changes, net-opened, log-gap]
        contain: s8
      - prod: Backups, locks and recovery
        icon: shield
        want: "Your way back: backups, resource locks and the storage that holds them — removed so the damage cannot be undone."
        paths:
          - t: Mass deletion after the locks come off
            how: "Once it holds enough rights, the attacker removes resource locks and deletes storage, backups and recovery points — over 100 delete attempts in about seven minutes in the Storm-3168 case.[^ms-secrets]"
            see: "A run of `delete` actions in the activity log, preceded by lock or backup-policy removals."
            mitre: [T1485, T1490]
            scenario: s17
            hunts: [mass-delete]
        contain: s17
      - prod: DevOps and pipelines
        icon: branch
        want: "Secrets in repositories and a federated deployment identity that pushes straight into production."
        paths:
          - t: A deployment identity is turned on the tenant
            how: "A federated pipeline identity, or secrets found in a repository, let the attacker deploy as your release process — trusted, and often broadly scoped.[^wif]"
            see: "Pipeline runs or service-connection changes out of hours in the DevOps audit log, then a workload-identity sign-in that used federation."
            mitre: [T1195.002, T1078.004]
            scenario: s16
            hunts: [devops-audit, sp-federated]
        contain: s16
```
