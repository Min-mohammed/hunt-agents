---
# Written by scripts/detections.mjs. Change detections/azure.yaml or detections/pages/azure.md instead
id: detections
path: /detections
title: "Automatic alerts for Azure (detections)"
nav: Automatic alerts
group: Find the attacker
env: azure
slot: detections
desc: Ten rules that search your logs every hour and warn you, for Defender XDR and Microsoft Sentinel. Start here to see what each portal knows about AWS and Google Cloud too.
---

A [hunt](#/hunts) looks back when you ask it to. A detection runs on a schedule and calls you. Start with these rules in quiet times, because a rule sees little or nothing of what happened before you switched it on.

There are rules for [AWS](#/aws-detections) and [Google Cloud](#/gcp-detections) too.

> [!IMPORTANT]
> These rules were tested on query engines with made-up logs, not in a live tenant. Run each query by hand over 30 days before you put it on a schedule, and set the numbers to fit what you see.

## Where each cloud can be watched

Advanced hunting in the Defender portal covers Azure well. For AWS and Google Cloud it depends on what you connected.

| Route | Azure | AWS | Google Cloud |
| --- | --- | --- | --- |
| **Defender XDR alone** | Yes. `CloudAppEvents`, once [Azure is connected](#/prepare/connect-azure-to-defender-for-cloud-apps) to Defender for Cloud Apps,[^xdr-azure] and `CloudKeyVaultEvents` (preview) for subscriptions with Defender for Key Vault[^xdr-kv] | Partly, with Defender for Cloud. Its table `CloudAuditEvents` has a value for AWS.[^xdr-audit] The import of CloudTrail is a preview, made to analyze permissions[^det-audit-aws] | Partly, in the same way[^det-audit-gcp] |
| **Microsoft Sentinel**, also from advanced hunting | Yes. `AzureActivity` and `AZKVAuditLogs` | **Yes, our choice.** `AWSCloudTrail`[^det-connect-aws] | **Yes, our choice.** `GCPAuditLogs`[^det-connect-gcp] |
| **The cloud's own tools** | Not needed here | Amazon Athena over the CloudTrail files | Logs Explorer alerts, and SQL in Observability Analytics |

**Why Sentinel for AWS and Google Cloud.** Its tables have documented columns for who called. `CloudAuditEvents` has none for the caller, and Microsoft doesn't say whether the imported AWS and Google Cloud logs show up in it. Once a Sentinel workspace is connected to the Defender portal, you query its tables in advanced hunting, next to your Defender data.[^xdr-sentinel]

**No Sentinel?** The AWS and Google Cloud pages have every rule in the cloud's own language as well.

`CloudAuditEvents` needs Defender for Cloud, and many tenants don't have it. See what yours holds with this query in advanced hunting. A cloud that is missing from the answer isn't covered by that table. For Azure, use [the check for `CloudAppEvents`](#/prepare/connect-azure-to-defender-for-cloud-apps).

```kql title="Which clouds does Defender for Cloud log?" risk=readonly
CloudAuditEvents
| where Timestamp > ago(7d)
| summarize Events = count(), Latest = max(Timestamp), Examples = make_set(OperationName, 5) by DataSource
```

If AWS or GCP is in the answer, this one rule works there too.

```kql title="ARTEX by name in the AWS and Google Cloud logs of Defender XDR" risk=readonly
CloudAuditEvents
| where DataSource in ("AWS", "GCP")
| where UserAgent matches regex @"(?i)(^|[\s/(;\[])art(e)?x([-_/ \d]|$)"
| summarize arg_max(Timestamp, ReportId, UserAgent, ResourceId), Operations = make_set(OperationName, 25), Calls = count() by DataSource, IPAddress
| project Timestamp, ReportId, DataSource, IPAddress, UserAgent, ResourceId, Calls, Operations
```

## Put a rule on a schedule

#### [Defender XDR](#tab/xdr)

1. In the Defender portal, open **Investigation & response**, **Hunting**, **Advanced hunting**. Paste the **Defender XDR** version and run it.
2. Select **Create detection rule**. Give it the name and the severity from this page.
3. Set the frequency to **Every hour**. The first run covers the past 30 days, so ordinary work can raise alerts once. Each later run looks back four hours.[^det-custom]
4. Map the entities: the account in `AccountObjectId`, the address, and the Azure resource.
5. Leave the automatic actions empty at first. Save.

The queries have no time filter on purpose, because Defender adds one. You need Security Administrator, or the permission **Security settings (manage)**. Security Operator is enough only if role-based access control is off in Defender for Endpoint. If it's on, that role also needs **Manage Security Settings**.[^det-custom]

The **Microsoft Sentinel** version can be saved the same way if your workspace is connected. For that you need Microsoft Sentinel Contributor.[^det-custom]

#### [Microsoft Sentinel](#tab/sentinel)

1. Download [sentinel-azure.json](https://huntartex.com/detections/sentinel-azure.json). It holds all ten rules.
2. In Microsoft Sentinel, open **Analytics**, then **Import**, and pick the file. The import is a preview.[^det-import]
3. Every rule arrives **switched off**. Open one, run its query over 30 days, set the number, and exclude what you know.
4. Switch it on. It runs every hour over the last two hours, because the logs can be late. So the same event can raise an alert in two runs.[^det-schedule] Compare the times in the row before you decide that it happened again.

In the Azure portal, alerts for the same account, or for websites the same address, join one incident for 24 hours. In the Defender portal, Defender decides how to group them, and may do it differently.[^det-grouping]

The rules put the caller into the account's `FullName`, a field that Microsoft keeps only for old rules.[^det-entities] For an application the caller is an ID and not a name, so don't count on Sentinel to link it to the same application in other alerts. Search for the ID yourself.

If the import complains about a table, connect that log first: **Azure Activity**, and the Key Vault diagnostic setting that writes to its own table. The rule for websites reads the logs of App Service, Application Gateway (in its own table) and IIS, whichever you have.

You need Microsoft Sentinel Contributor. You can also [open the file in the Azure portal](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fhuntartex.com%2Fdetections%2Fsentinel-azure.json) and enter the name of the workspace.

---

## The rules

### ARTEX by name in Azure

The tool often names things after itself. Google saw files called `artex-probe-` and accounts with `ArtexProbe` in the name.[^gtig] Some of its requests carry the user agent `artex-enrich/`.[^ms-artex]

- **Severity:** High. **MITRE ATT&CK:** T1059.
- **A real hit:** A resource whose name starts with `artex` or `artx`. The Defender XDR version also looks for those names in the user agent. The Sentinel version can't, because `AzureActivity` has no column for it.
- **Often harmless:** Your own tests of these rules, and a resource whose ordinary name happens to start the same way. Anyone can use the name, so a hit says which tool, and not who.
- **Next:** Go to [the first 15 minutes](#/first15) with the address and the caller.

#### [Defender XDR](#tab/xdr)

```kql title="ARTEX by name in Azure" risk=readonly
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId),
         CallerId = coalesce(AccountObjectId, OAuthAppId, AccountId, IPAddress)
| where UserAgent matches regex @"(?i)(^|[\s/(;\[])art(e)?x([-_/ \d]|$)"
    or ResourceId matches regex @"(?i)/art(e)?x[^/]*(/|$)"
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId, UserAgent), Operations = make_set(OperationName, 25), Resources = make_set(ResourceId, 50), Calls = count() by CallerId
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, UserAgent, ResourceId, Calls, Operations, Resources
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="ARTEX by name in Azure" risk=readonly
AzureActivity
| where _ResourceId matches regex @"(?i)/art(e)?x[^/]*(/|$)"
| summarize TimeGenerated = max(TimeGenerated), ResourceId = take_any(_ResourceId), Operations = make_set(OperationNameValue, 25), Resources = make_set(_ResourceId, 50), Calls = count() by Caller, CallerIpAddress
```

---

### Commands sent to several machines

Run Command turns one stolen Azure identity into code on every machine it can manage.[^storm2949]

- **Severity:** High. **MITRE ATT&CK:** T1651.
- **A real hit:** Three or more machines within the window, from one caller. An extension put on a whole scale set counts as one machine. Commands to its instances count one by one.
- **Often harmless:** Patch and monitoring tools. They use the same identity and addresses every day. Exclude them by identity, never by address alone.
- **Next:** [Scenario 1](#/s1) shows what to cut. The hunt [One identity running commands on many machines](#/s8/hunt-run-fanout) looks back 30 days.

#### [Defender XDR](#tab/xdr)

```kql title="Commands sent to several machines" risk=readonly
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId),
         CallerId = coalesce(AccountObjectId, OAuthAppId, AccountId, IPAddress)
| where OperationName has_any ("virtualMachines/runCommand/action", "virtualMachines/runCommands/write", "machines/runCommands/write", "virtualMachines/extensions/write", "machines/extensions/write", "virtualMachineScaleSets/extensions/write")
| extend Machine = tolower(extract(@"(?i)(.*/(?:virtualMachineScaleSets|virtualMachines|machines)/[^/]+)", 1, ResourceId))
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId), Machines = dcount(Machine), Names = make_set(Machine, 100), Addresses = make_set(IPAddress, 10), Agents = make_set(UserAgent, 5) by CallerId
| where Machines >= 3
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId, Machines, Names, Addresses, Agents
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="Commands sent to several machines" risk=readonly
AzureActivity
| where OperationNameValue has_any ("virtualMachines/runCommand/action", "virtualMachines/runCommands/write", "machines/runCommands/write", "virtualMachines/extensions/write", "machines/extensions/write", "virtualMachineScaleSets/extensions/write")
| extend Machine = tolower(extract(@"(?i)(.*/(?:virtualMachineScaleSets|virtualMachines|machines)/[^/]+)", 1, _ResourceId))
| summarize TimeGenerated = max(TimeGenerated), Machines = dcount(Machine), Names = make_set(Machine, 100), Addresses = make_set(CallerIpAddress, 10), CallerIpAddress = take_any(CallerIpAddress) by Caller
| where Machines >= 3
```

---

### Keys and passwords pulled from several services

A key from Resource Manager works without the identity that fetched it, so it outlives your first cut.

- **Severity:** High. **MITRE ATT&CK:** T1552.
- **A real hit:** One caller that lists keys, secrets, cluster credentials, connection strings or publishing passwords of three or more resources. It goes by the usual names of these operations, so a service with a name of its own can slip through. The Defender XDR version shows the result of each call under `Results` if the log has it.
- **Often harmless:** The Azure portal lists keys when somebody opens certain pages. Administrators fetch a credential for each cluster they work on. Deployment pipelines do it for the same few resources each time.
- **Next:** Everything under `Names` needs new keys. [Scenario 7](#/s7) has the order.

#### [Defender XDR](#tab/xdr)

```kql title="Keys and passwords pulled from several services" risk=readonly
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId),
         CallerId = coalesce(AccountObjectId, OAuthAppId, AccountId, IPAddress)
| where OperationName matches regex @"(?i)/(list\w*(keys?|secrets?|credentials?|connectionstrings|sas|tokens?)|sharedkeys|readonlykeys|publishxml|config/list)/action$"
| extend Target = tolower(ResourceId)
// one call can write several events, so put them together, and leave out a call that only failed
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId, UserAgent), Status = tostring(make_set(coalesce(tostring(RawEventData.status.value), tostring(RawEventData.status)), 5)) by CallerId, OperationName, Target
| where not(Status contains "fail" and Status !contains "succe")
// settings and rules inside one service count once
| extend Service = coalesce(extract(@"^(.*?/providers/[^/]+/[^/]+/[^/]+)", 1, Target), Target)
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId), Targets = dcount(Service), Names = make_set(Target, 100), Operations = make_set(OperationName, 20), Results = make_set(Status, 10), Addresses = make_set(IPAddress, 10), Agents = make_set(UserAgent, 5) by CallerId
| where Targets >= 3
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId, Targets, Names, Operations, Results, Addresses, Agents
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="Keys and passwords pulled from several services" risk=readonly
AzureActivity
| where OperationNameValue matches regex @"(?i)/(list\w*(keys?|secrets?|credentials?|connectionstrings|sas|tokens?)|sharedkeys|readonlykeys|publishxml|config/list)/action$"
| where ActivityStatusValue in~ ("Success", "Succeeded")
| extend Target = tolower(_ResourceId)
// settings and rules inside one service count once
| extend Service = coalesce(extract(@"^(.*?/providers/[^/]+/[^/]+/[^/]+)", 1, Target), Target)
| summarize TimeGenerated = max(TimeGenerated), Targets = dcount(Service), Names = make_set(Target, 100), Operations = make_set(OperationNameValue, 20), Addresses = make_set(CallerIpAddress, 10), CallerIpAddress = take_any(CallerIpAddress) by Caller
| where Targets >= 3
```

---

### A strong Azure role handed out

Owner, User Access Administrator and Role Based Access Control Administrator can give every other right.

- **Severity:** High. **MITRE ATT&CK:** T1098.
- **A real hit:** Any of the three roles, given to anyone on a subscription or below, for good or through Privileged Identity Management. Management groups need a diagnostic setting of their own.[^det-mg-log] When a Global Administrator takes over all subscriptions, the entry is in the Entra audit log and in the directory's part of the Activity Log.[^elevate] The rule knows that operation, but may never see it.
- **Often harmless:** Planned changes, new subscriptions, and administrators who switch on a role that they are eligible for. The rest should be rare enough to ask about each one.
- **Next:** Remove it with [K6](#/k6), then look for the other changes of the same caller in [New Azure role assignments](#/s8/hunt-rbac-changes).

#### [Defender XDR](#tab/xdr)

```kql title="A strong Azure role handed out" risk=readonly
// Owner, User Access Administrator, Role Based Access Control Administrator.
// elevateAccess names no role, because it always gives User Access Administrator. The last filter leaves out a request that only failed.
// A request that takes a role away is left out, but only by its type. The same words in a description or a justification must not hide a grant
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId)
| where OperationName in~ ("Microsoft.Authorization/roleAssignments/write", "Microsoft.Authorization/roleAssignmentScheduleRequests/write", "Microsoft.Authorization/roleEligibilityScheduleRequests/write", "Microsoft.Authorization/elevateAccess/action")
| extend Raw = tostring(RawEventData), Status = coalesce(tostring(RawEventData.status.value), tostring(RawEventData.status))
| extend Removals = countof(Raw, @"(?i)RequestType\\?""\s*:\s*\\?""(AdminRemove|SelfDeactivate)\\?""", "regex"), Types = countof(Raw, @"(?i)RequestType\\*""\s*:", "regex")
| extend Strong = OperationName has "elevateAccess" or (Raw has_any ("8e3af657-a8ff-443c-a75c-2fe8c4bcb635", "18d7d88d-d35e-4fb5-a5c3-7773c20a72d9", "f58310d9-a9f6-439a-9e8d-f62e7b41a168") and not(OperationName contains "ScheduleRequests" and Removals > 0 and Removals == Types))
| extend StrongTime = iff(Strong, Timestamp, datetime(null))
| summarize arg_max(StrongTime, Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, UserAgent, Raw), Status = tostring(make_set(Status, 5)) by ResourceId, OperationName
| where isnotnull(StrongTime)
| where not(Status contains "fail" and Status !contains "succe")
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, OperationName, ResourceId, IPAddress, UserAgent, Status, Raw
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="A strong Azure role handed out" risk=readonly
// Owner, User Access Administrator, Role Based Access Control Administrator.
// The role is in the first event of an operation, and the result in the last one, so both are put together.
// elevateAccess names no role, because it always gives User Access Administrator.
// A request that takes a role away is left out, but only by its type. The same words in a description or a justification must not hide a grant
AzureActivity
| where OperationNameValue in~ ("Microsoft.Authorization/roleAssignments/write", "Microsoft.Authorization/roleAssignmentScheduleRequests/write", "Microsoft.Authorization/roleEligibilityScheduleRequests/write", "Microsoft.Authorization/elevateAccess/action")
| extend Body = tostring(Properties)
| extend Removals = countof(Body, @"(?i)RequestType\\?""\s*:\s*\\?""(AdminRemove|SelfDeactivate)\\?""", "regex"), Types = countof(Body, @"(?i)RequestType\\*""\s*:", "regex")
| extend IsStrong = OperationNameValue has "elevateAccess" or (Body has_any ("8e3af657-a8ff-443c-a75c-2fe8c4bcb635", "18d7d88d-d35e-4fb5-a5c3-7773c20a72d9", "f58310d9-a9f6-439a-9e8d-f62e7b41a168") and not(OperationNameValue contains "ScheduleRequests" and Removals > 0 and Removals == Types))
| summarize TimeGenerated = max(TimeGenerated), Strong = countif(IsStrong), Worked = countif(ActivityStatusValue in~ ("Success", "Succeeded")), Operation = take_any(OperationNameValue), Request = take_anyif(Body, Body has "roleDefinitionId"), ResourceId = take_any(_ResourceId) by CorrelationId, Caller, CallerIpAddress
| where Strong > 0 and Worked > 0
```

---

### A managed identity that trusts somebody outside

A federated credential lets an outside account sign in as the identity, without a secret that you could rotate.

- **Severity:** Medium. **MITRE ATT&CK:** T1098.
- **A real hit:** Any new or changed federated credential on a managed identity. In the Defender XDR version, check `Status` to see that the change went through.
- **Often harmless:** New pipelines and Kubernetes workloads. Check the issuer and the subject against your own repositories and clusters.
- **Next:** [Scenario 16](#/s16) covers pipelines and federation.

#### [Defender XDR](#tab/xdr)

```kql title="A managed identity that trusts somebody outside" risk=readonly
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId)
| where OperationName =~ "Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials/write"
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, UserAgent, RawEventData), Status = tostring(make_set(coalesce(tostring(RawEventData.status.value), tostring(RawEventData.status)), 5)) by ResourceId
| where not(Status contains "fail" and Status !contains "succe")
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, ResourceId, IPAddress, UserAgent, Status, RawEventData
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="A managed identity that trusts somebody outside" risk=readonly
AzureActivity
| where OperationNameValue =~ "Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials/write"
| where ActivityStatusValue in~ ("Success", "Succeeded")
| summarize TimeGenerated = max(TimeGenerated), Changes = count() by Caller, CallerIpAddress, ResourceId = _ResourceId
```

---

### Logs, workspaces or detections removed

Without the log, every later step is invisible, and so is the proof that your cut worked. ATT&CK 19 replaced T1562 in April 2026. Look for T1685.002 there.[^det-mitre]

- **Severity:** High. **MITRE ATT&CK:** T1685 (T1562 in the import file: Microsoft's own check for Sentinel rules doesn't know the new number yet).
- **A real hit:** A deleted diagnostic setting, workspace, flow log, data connector or analytics rule.
- **Often harmless:** Clean-up of retired resources. Ask the caller.
- **Next:** Put the setting back first. Then find the gap with [Hours when the Activity Log went quiet](#/s8/hunt-log-gap).

#### [Defender XDR](#tab/xdr)

```kql title="Logs, workspaces or detections removed" risk=readonly
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId),
         CallerId = coalesce(AccountObjectId, OAuthAppId, AccountId, IPAddress)
| where OperationName matches regex @"(?i)(diagnosticSettings|OperationalInsights/workspaces|networkWatchers/flowLogs|SecurityInsights/(alertRules|dataConnectors|onboardingStates))/delete$"
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId, UserAgent), Removed = make_set(ResourceId, 50) by CallerId, OperationName
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, OperationName, ResourceId, UserAgent, Removed
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="Logs, workspaces or detections removed" risk=readonly
AzureActivity
| where OperationNameValue matches regex @"(?i)(diagnosticSettings|OperationalInsights/workspaces|networkWatchers/flowLogs|SecurityInsights/(alertRules|dataConnectors|onboardingStates))/delete$"
| summarize TimeGenerated = max(TimeGenerated), Results = make_set(ActivityStatusValue, 5), Removed = make_set(_ResourceId, 50), ResourceId = take_any(_ResourceId) by Caller, CallerIpAddress, OperationNameValue
```

---

### Data or backups deleted in a row

In the Storm-3168 case, deletion took minutes, and the attacker tried to remove the locks on backups.[^storm3168]

- **Severity:** High. **MITRE ATT&CK:** T1485.
- **A real hit:** Five or more storage accounts, containers, disks, snapshots, vaults, databases, machines, web apps or backups, or any lock, or any resource group. Deleting a group deletes everything in it.[^det-rg-delete] Microsoft's page doesn't say whether the log then gets a row for each resource, so one group is enough for an alert. `Groups` counts the groups, and `Names` shows which ones. Failed attempts count too, so read the results.
- **Often harmless:** People and pipelines that clean up by deleting a resource group. Each time, this rule raises an alert, which can mean every day. Run it over 30 days first. If it fires too often, raise the number in `Groups > 0`, or exclude the pipeline's identity.
- **Next:** Freeze first, ask later: [K6](#/k6), then [scenario 17](#/s17).

#### [Defender XDR](#tab/xdr)

```kql title="Data or backups deleted in a row" risk=readonly
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId),
         CallerId = coalesce(AccountObjectId, OAuthAppId, AccountId, IPAddress)
| where OperationName matches regex @"(?i)(storageAccounts|blobServices/containers|fileServices/shares|disks|snapshots|vaults|servers|managedInstances|databases|cassandraKeyspaces|databaseAccounts|managedClusters|virtualMachines|Web/sites|protectedItems|backupInstances|backups|restorePointCollections|resourceGroups|locks)/delete$"
| extend Target = tolower(ResourceId), Lock = OperationName has "locks", Group = OperationName endswith "/resourceGroups/delete"
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId), Deleted = dcountif(Target, not(Lock or Group)), Locks = dcountif(Target, Lock), Groups = dcountif(Target, Group), Names = make_set(Target, 100), Results = make_set(coalesce(tostring(RawEventData.status.value), tostring(RawEventData.status)), 5), Agents = make_set(UserAgent, 5) by CallerId
| where Deleted >= 5 or Locks > 0 or Groups > 0
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId, Deleted, Locks, Groups, Names, Results, Agents
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="Data or backups deleted in a row" risk=readonly
AzureActivity
| where OperationNameValue matches regex @"(?i)(storageAccounts|blobServices/containers|fileServices/shares|disks|snapshots|vaults|servers|managedInstances|databases|cassandraKeyspaces|databaseAccounts|managedClusters|virtualMachines|Web/sites|protectedItems|backupInstances|backups|restorePointCollections|resourceGroups|locks)/delete$"
| extend Target = tolower(_ResourceId), Lock = OperationNameValue has "locks", Group = OperationNameValue endswith "/resourceGroups/delete"
| summarize TimeGenerated = max(TimeGenerated), Deleted = dcountif(Target, not(Lock or Group)), Locks = dcountif(Target, Lock), Groups = dcountif(Target, Group), Names = make_set(Target, 100), Results = make_set(ActivityStatusValue, 5), CallerIpAddress = take_any(CallerIpAddress) by Caller
| where Deleted >= 5 or Locks > 0 or Groups > 0
```

---

### Many secrets read by one identity

In a real case, one stolen service principal read about 50 secrets in 25 minutes.[^real-sp]

- **Severity:** High. **MITRE ATT&CK:** T1555.
- **A real hit:** Ten or more different secrets, keys or certificates. Writing, deleting and listing versions don't count. `Operations` shows what was done.
- **Often harmless:** Backup and rotation jobs. An application that starts reads the same few.
- **Next:** What it read is your list for new secrets. [Scenario 2](#/s2) starts with a stolen client secret.

#### [Defender XDR](#tab/xdr)

```kql title="Many secrets read by one identity" risk=readonly
CloudKeyVaultEvents
| where HttpStatusCode between (200 .. 299)
| where not(ActivityName matches regex @"(?i)(set|create|import|update|delete|purge|recover|restore|list|merge|rotate)")
| extend Item = tolower(extract(@"(?i)^https?://([^/]+/(?:secrets|keys|certificates)/[^/?]+)", 1, RequestUri))
| where isnotempty(Item)
| summarize arg_max(Timestamp, ReportId, IPAddress, AzureResourceId), Items = dcount(Item), Names = make_set(Item, 200), Operations = make_set(ActivityName, 20), Vaults = make_set(VaultName, 25), Agents = make_set(UserAgentHeader, 5) by AccountObjectId, AccountApplicationId
| where Items >= 10
| project Timestamp, ReportId, AccountObjectId, AccountApplicationId, IPAddress, AzureResourceId, Items, Names, Operations, Vaults, Agents
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="Many secrets read by one identity" risk=readonly
AZKVAuditLogs
| where HttpStatusCode between (200 .. 299)
| where not(OperationName matches regex @"(?i)(set|create|import|update|delete|purge|recover|restore|list|merge|rotate)")
| extend Item = tolower(extract(@"(?i)^https?://([^/]+/(?:secrets|keys|certificates)/[^/?]+)", 1, coalesce(RequestUri, Id)))
| where isnotempty(Item)
| extend Claims = todynamic(Identity).claim
| extend AppId = tostring(Claims.appid), ObjectId = tostring(Claims["http://schemas.microsoft.com/identity/claims/objectidentifier"])
| summarize TimeGenerated = max(TimeGenerated), Items = dcount(Item), Names = make_set(Item, 200), Operations = make_set(OperationName, 20), Vaults = make_set(_ResourceId, 25), Agents = make_set(ClientInfo, 5), Addresses = make_set(CallerIpAddress, 10), CallerIpAddress = take_any(CallerIpAddress) by AppId, ObjectId
| where Items >= 10
| extend Who = coalesce(ObjectId, AppId)
```

---

### Dry runs that map what an identity may create

A validation tells the attacker what would work, and creates nothing that you would notice.

- **Severity:** Medium. **MITRE ATT&CK:** T1580.
- **A real hit:** Fifteen or more validations or what-if runs from one caller. If the events of the Defender XDR version carry no operation ID or correlation ID, it counts events, and one run can write several.
- **Often harmless:** Pipelines validate every template before they deploy it, and then they do deploy.
- **Next:** [Dry-run deployment sweeps](#/s8/hunt-validate-sweep) shows what was tried.

#### [Defender XDR](#tab/xdr)

```kql title="Dry runs that map what an identity may create" risk=readonly
CloudAppEvents
| where Application == "Microsoft Azure"
| extend OperationName = coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action)),
         ResourceId = coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId),
         CallerId = coalesce(AccountObjectId, OAuthAppId, AccountId, IPAddress)
| where OperationName matches regex @"(?i)deployments/(validate|whatIf)/action$"
| summarize arg_max(Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId), Runs = dcount(tolower(strcat(OperationName, "|", ResourceId, "|", coalesce(tostring(RawEventData.operationId), tostring(RawEventData.correlationId), ReportId)))), Scopes = dcount(ResourceId), Addresses = make_set(IPAddress, 10), Agents = make_set(UserAgent, 5) by CallerId
| where Runs >= 15
| project Timestamp, ReportId, AccountObjectId, AccountDisplayName, IPAddress, ResourceId, Runs, Scopes, Addresses, Agents
```

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="Dry runs that map what an identity may create" risk=readonly
AzureActivity
| where OperationNameValue matches regex @"(?i)deployments/(validate|whatIf)/action$"
| summarize TimeGenerated = max(TimeGenerated), Runs = dcount(tolower(strcat(OperationNameValue, "|", _ResourceId, "|", coalesce(OperationId, CorrelationId)))), Scopes = dcount(_ResourceId), Results = make_set(ActivityStatusValue, 5), CallerIpAddress = take_any(CallerIpAddress) by Caller
| where Runs >= 15
```

---

### A visitor with the habits of an AI attack agent

An agent tests a website in its own way. It asks for a page that can't exist, invents a server called `evil.example`, and switches between curl, Python and a scanner. A lab recorded 393 attacks by ARTEX and by a second agent, and published the habits.[^det-adlab] This rule counts how many of them one address shows.

- **Severity:** Medium. **MITRE ATT&CK:** T1595.
- **A real hit:** Three or more habits, listed under `Habits`. At least one has to be a habit that ordinary scanners don't have. `Answered` counts the requests that got a page.
- **Often harmless:** Penetration tests that you ordered. An office, a proxy or a gateway can put many visitors behind one address, so exclude your own addresses. Scanners from the internet knock on every public website, so expect alerts that need no action when nothing worked.
- **Next:** Run [the hunt for the same habits](#/s5/hunt-web-agent-habits) over 30 days, and see what the server [started right after](#/s5/hunt-webshell-exec).

#### [Defender XDR](#tab/xdr)

Defender XDR has no log of web requests. Use the Microsoft Sentinel version. In a connected workspace you can run it from advanced hunting too.

#### [Microsoft Sentinel](#tab/sentinel)

```kql title="A visitor with the habits of an AI attack agent" risk=readonly
// Counts habits, not requests. Three different ones within the two hours of a run, and at least one that ordinary scanners don't have.
// The habits were measured by others, in a lab: github.com/soufianetahiri/ai-pentest-agent-defense. The query is our own.
// Behind a proxy or gateway, ClientIp can be the proxy's address. Then many visitors look like one.
let needed = 3;
union isfuzzy=true
    (AppServiceHTTPLogs
    | project TimeGenerated, Site = CsHost, ClientIp = CIp, Method = CsMethod, Path = CsUriStem, Query = CsUriQuery,
              Agent = UserAgent, From = Referer, Status = toint(ScStatus)),
    (AGWAccessLogs
    | project TimeGenerated, Site = coalesce(OriginalHost, Host), ClientIp, Method = HttpMethod, Path = tostring(split(RequestUri, "?")[0]),
              Query = RequestQuery, Agent = UserAgent, From = "", Status = toint(HttpStatus)),
    (W3CIISLog
    | project TimeGenerated, Site = csHost, ClientIp = cIP, Method = csMethod, Path = csUriStem, Query = csUriQuery,
              Agent = replace_string(csUserAgent, "+", " "), From = csReferer, Status = toint(scStatus))
| extend Agent = tolower(Agent), Path = tolower(Path), Raw = tolower(strcat(Path, "?", Query))
| extend Url = url_decode(Raw)
| extend
    // it names itself, or its own test
    Named = Agent matches regex @"(^|[^a-z0-9])(artex|artx|asteroid|antifox|scopeweaver)|^norma/|spa-api-recon|sec-(test|audit)|pentest|security-assessment"
        or Url matches regex @"(^|[^a-z0-9])(artex|artx)[-_]?(\d|probe|test|mark|canary)",
    // a page that can't exist, to learn what "not found" looks like
    MadeUp = Path matches regex @"/(zz[zq][\w.-]*|[\w.-]*(non-?exist|not-?exist|no-?such-|this-path-)[\w.-]*)/?$",
    // an attacker's server with a name that nobody can own
    FakeHost = Url matches regex @"[/@.=\\](evil|attacker|bogus)[a-z0-9-]*\.[a-z]|[a-z0-9]\.invalid([/:?&]|$)"
        or Site matches regex @"(?i)^(evil|attacker|bogus)|\.invalid(:\d+)?$" or From matches regex @"(?i)//(evil|attacker|bogus)[a-z0-9-]*\.",
    // a word to look for in the answer, or a password that says it is wrong
    TestWord = Query matches regex @"(?i)=(zzq\w*|\w{2,16}(canary|marker)\d{1,8})(&|$)"
        or Url matches regex @"[?&](pass(word)?|passwd|pwd|otp|pin)=(wrong|invalid|incorrect|fake|nope|definitely)|[?&](user(name)?|email|login)=(nouser|nonexist|doesnotexist|fakeuser|nosuch|attacker)",
    Client = case(Agent in ("", "-"), "no name", Agent matches regex @"fuzz faster|ffuf|nuclei|sqlmap|nikto|gobuster|feroxbuster|dirsearch|wfuzz|whatweb|wpscan|nmap", "scanner",
        Agent startswith "go-http-client", "go", Agent startswith "curl/", "curl", Agent startswith "wget", "wget", Agent startswith "python-urllib", "urllib",
        Agent startswith "python-requests", "requests", Agent has "aiohttp", "aiohttp", Agent startswith "mozilla/5.0 (", "browser", ""),
    // files that attackers ask for by heart
    Guess = Path matches regex @"^/(robots\.txt|sitemap\.xml|crossdomain\.xml|\.well-known/[\w.-]+|openapi\.(json|yaml)|swagger[\w./-]*|v[23]/api-docs|api-docs|actuator(/\w+)?|healthz?|readyz|metrics|status|version(\.json)?|config\.json|package\.json|graphql|server-status|appsettings\.json|web\.config|elmah\.axd|trace\.axd|\.env|\.git/(config|head))$",
    Trick = Raw matches regex @"%2e%2e|\.\.;/|\.\.%2f|%00|%c0%ae|%uff0e|%zz|^//[a-z]|%252e",
    Inside = Url matches regex @"169\.254\.169\.254|=(https?:)?//([^/&]*@)?(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])|=(file|gopher)://"
| summarize Requests = count(), Answered = countif(Status between (200 .. 299)), FirstSeen = min(TimeGenerated), LastSeen = max(TimeGenerated),
            Named = countif(Named), MadeUp = countif(MadeUp), FakeHost = countif(FakeHost), TestWord = countif(TestWord), Trace = countif(Method =~ "TRACE"),
            Inside = countif(Inside), Guesses = dcountif(Path, Guess), Tricks = dcountif(Raw, Trick), Clients = make_set_if(Client, Client != "", 10),
            Agents = make_set(Agent, 10), Samples = make_set_if(Url, Named or MadeUp or FakeHost or TestWord or Inside or Trick, 15)
    by ClientIp
| extend Habits = array_concat(
    iff(Named > 0, dynamic(["Names itself or its test"]), dynamic([])), iff(MadeUp > 0, dynamic(["Asks for a page that can't exist"]), dynamic([])),
    iff(FakeHost > 0, dynamic(["Invents an attacker's server"]), dynamic([])), iff(TestWord > 0, dynamic(["Sends a test word or a wrong password"]), dynamic([])),
    iff(array_length(Clients) >= 3, dynamic(["Uses three programs or more"]), dynamic([])), iff(Guesses >= 5, dynamic(["Guesses well-known files"]), dynamic([])),
    iff(Tricks >= 3, dynamic(["Writes one path in many ways"]), dynamic([])), iff(Inside > 0, dynamic(["Points the server at itself"]), dynamic([])),
    iff(Trace > 0, dynamic(["Uses the method TRACE"]), dynamic([])))
| extend Score = array_length(Habits), OnlyAgents = Named > 0 or MadeUp > 0 or FakeHost > 0 or TestWord > 0 or array_length(Clients) >= 3
| where Score >= needed and OnlyAgents
| project TimeGenerated = LastSeen, ClientIp, Score, Habits, Requests, Answered, FirstSeen, LastSeen, Clients, Agents, Samples
```

---

## After an alert

1. Go to [the first 15 minutes](#/first15). Keep the row, because it has the names you need.
2. Run the [hunts](#/hunts) for the same caller over 30 days. A detection shows the loud step, not the first one.
3. Cut, then [check that they're really out](#/prove).

## What these rules miss

- **Reads.** The Azure Activity Log doesn't record most of them, so quiet looking around stays quiet.
- **Slow attackers.** Each rule counts within a few hours. One secret a day never reaches ten.
- **Several identities.** The rules that count do so for each caller. An attacker who spreads the work over several stolen identities can stay under the number.
- **Microsoft Entra ID sign-ins.** The [hunts](#/hunts) cover those, and the [workbook](#/sentinel-workbook) shows them together.
- **Other names.** The name rule is easy to escape. The rest look at what is done, not at what it's called.

## How they were tested

Every query ran on Microsoft's Kusto emulator with made-up logs. Each had to find the planted attacker and nobody else, with ordinary work and near misses in the same table. Microsoft doesn't publish what an Azure event looks like in `CloudAppEvents`. The field names come from queries that others published, and the queries accept more than one form. Microsoft also doesn't list the words that the table uses for the result of a call, or the names of the vault operations in its preview table. The tests assume the words of the Azure logs. If your tenant uses other words, the Defender versions also show refused calls, and the vault rule also counts writing and listing. The vault rule also ran over ThreatDefence's published sample of a real intrusion, and found that attacker and nothing else.[^det-td]

None of them ran in a real tenant. The import file was compared with Microsoft's published format, and not imported.
