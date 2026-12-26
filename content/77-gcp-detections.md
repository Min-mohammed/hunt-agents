---
# Written by scripts/detections.mjs. Change detections/gcp.yaml or detections/pages/gcp.md instead
id: gcp-detections
path: /google-cloud/detections
title: "Automatic alerts for Google Cloud (detections)"
nav: Automatic alerts
group: Find the attacker
env: gcp
slot: detections
desc: Twelve rules that search Google's audit logs on a schedule and warn you. For Microsoft Sentinel, the Defender portal and Google's own logging tools.
---

A [hunt](#/hunts) looks back when you ask it to. A detection runs on a schedule and calls you. All twelve read Cloud Audit Logs, and each comes in two languages.

**No public report shows ARTEX in Google Cloud yet.** These rules carry over what it does in AWS and Azure, and what other attackers did in Google Cloud.

> [!IMPORTANT]
> These rules were tested with made-up logs, not in a real project or Sentinel workspace. Run each by hand over 30 days first, and set the numbers to fit.

## Pick your tool

| You have | Use | Why |
| --- | --- | --- |
| Microsoft Sentinel | The **Sentinel and Defender** version | The table `GCPAuditLogs` holds who, from where and what. It can also raise the alert[^det-connect-gcp] |
| Sentinel, connected to the Defender portal | The same version, in advanced hunting | You see Google Cloud next to your Defender data, and can save it as a custom detection[^xdr-sentinel][^det-custom] |
| Defender XDR without Sentinel | One rule, on [the Azure page](#/detections/where-each-cloud-can-be-watched) | What reaches the Defender table from Google Cloud isn't documented well enough for more |
| Only Google Cloud, and one entry is enough | The **Logs Explorer** filter | A log alert needs no extra setup[^det-gcp-log-alert] |
| Only Google Cloud, and something is counted | The **SQL** version | A log alert can't count. SQL in Observability Analytics can, and its alerts are a preview[^det-gcp-sql-alert] |

## Switch on the logs first

Three rules need **data access logs**, and Google leaves them off by default: the refusals, the acting as other accounts, and the secrets. They say so below. [Set up your access and tools](#/gcp-prepare) has the settings. Without them, those rules stay silent, and that looks the same as good news.

## Put them on a schedule

#### [Sentinel and Defender](#tab/sentinel)

**All at once, in Sentinel**

1. Connect the audit logs with the **Google Cloud Platform Audit Logs** connector, and wait until `GCPAuditLogs` has rows.[^det-connect-gcp]
2. Download [sentinel-gcp.json](https://raw.githubusercontent.com/Min-mohammed/hunt-agents/main/detections/sentinel-gcp.json). In Microsoft Sentinel, open **Analytics**, then **Import**, and pick the file. The import is a preview.[^det-import]
3. Every rule arrives **switched off**. Open one, run its query over 30 days, set the number, and exclude what you know.
4. Switch it on. It runs every hour over the last two hours, because the logs can be late.

You can also [open the file in the Azure portal](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2FMin-mohammed%2Fhunt-agents%2Fmain%2Fdetections%2Fsentinel-gcp.json) and enter the name of the workspace.

**One by one, in the Defender portal**

1. Open **Investigation & response**, **Hunting**, **Advanced hunting**. Paste the query, and set the time picker.
2. Run it, then select **Create detection rule**. Hourly is a good start.
3. Map the account to `PrincipalEmail` and the address to `CallerIp`. For Sentinel tables you do this by hand.[^det-custom]

#### [Google Cloud](#tab/google)

**A filter**

1. Open **Logging**, **Logs Explorer**, and choose the project. Paste the filter and run it over 30 days.
2. Select **Create log alert** in the results. Name it, set the time between notifications, and choose who gets them.[^det-gcp-log-alert]
3. Repeat it in each project. Entries that an exclusion drops never reach the alert.

**A SQL query**

1. Upgrade the log bucket to Observability Analytics and link a BigQuery dataset to it.[^det-gcp-sql-alert]
2. Put your project and dataset where the query says `YOUR_PROJECT.YOUR_LINKED_DATASET`.
3. Run it, then create the alert from the results: every hour, over the last two hours, if there is at least one row. The query has no time filter on purpose, because the alert sets the window.
4. These runs are billed as BigQuery queries.

---

## The rules

### ARTEX by name in Google Cloud

The names come from AWS and Azure.[^aws-artex] No public report shows them in Google Cloud yet.

- **Severity:** High. **MITRE ATT&CK:** T1059.
- **A real hit:** Any hit in a user agent, or a resource whose name starts that way.
- **Often harmless:** Your own tests of these rules.
- **Next:** [Attack 1](#/gs1), then [G1](#/g1).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="ARTEX by name in Google Cloud" risk=readonly
GCPAuditLogs
| extend Agent = tostring(RequestMetadata.callerSuppliedUserAgent), CallerIp = tostring(RequestMetadata.callerIp)
| where Agent matches regex @"(?i)(^|[\s/(;])art(e)?x([-_/ \d]|$)" or GCPResourceName matches regex @"(?i)/art(e)?x[-_\d][^/]*"
| summarize TimeGenerated = max(TimeGenerated), Calls = count(), Methods = make_set(MethodName, 50), Resources = make_set(GCPResourceName, 25), Agents = make_set(Agent, 10) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

Filter for the Logs Explorer.

```text title="ARTEX by name in Google Cloud" risk=readonly
log_id("cloudaudit.googleapis.com/activity") OR log_id("cloudaudit.googleapis.com/data_access")
protoPayload.requestMetadata.callerSuppliedUserAgent=~"(?i)(^|[ /(;])art(e)?x([-_/ 0-9]|$)" OR protoPayload.resourceName=~"(?i)/art(e)?x[-_0-9]"
```

---

### One account, refused all over your projects

An agent with a new key asks for everything, and most of it is refused.[^gtig]

- **Severity:** High. **MITRE ATT&CK:** T1580.
- **Needs data access logs.** Google leaves them off by default.
- **A real hit:** Refusals from five or more services.
- **Often harmless:** Inventory tools with too few rights. They come from the same address every day.
- **Next:** [Attack 1](#/gs1) for a key, [attack 2](#/gs2) for a machine's account.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="One account, refused all over your projects" risk=readonly
GCPAuditLogs
| where tostring(Status.code) == "7" and isnotempty(PrincipalEmail)
| extend CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Refused = count(), Services = dcount(ServiceName), Methods = make_set(MethodName, 50), Projects = make_set(ProjectId, 25), Addresses = make_set(CallerIp, 10), CallerIp = take_any(CallerIp) by PrincipalEmail
| where Services >= 5
```

#### [Google Cloud](#tab/google)

SQL for Observability Analytics.

```sql title="One account, refused all over your projects" risk=readonly
SELECT proto_payload.audit_log.authentication_info.principal_email AS who, MAX(timestamp) AS last_seen, COUNT(*) AS refused,
       COUNT(DISTINCT proto_payload.audit_log.service_name) AS services, ARRAY_AGG(DISTINCT proto_payload.audit_log.method_name) AS methods
FROM `YOUR_PROJECT.YOUR_LINKED_DATASET._AllLogs`
WHERE proto_payload.audit_log.status.code = 7
  AND proto_payload.audit_log.authentication_info.principal_email != ''
GROUP BY who
HAVING COUNT(DISTINCT proto_payload.audit_log.service_name) >= 5
```

---

### A new key that lives outside Google Cloud

In a real case from April 2026 the attacker made an Editor account and exported its key.[^gcp-r-tracker]

- **Severity:** High. **MITRE ATT&CK:** T1098.
- **A real hit:** A new or uploaded service account key, storage HMAC key or API key.
- **Often harmless:** Teams that still work with key files. Each one is worth a question.
- **Next:** [Attack 11](#/gs11). [G1](#/g1) switches off a service account key, [G5](#/g5) an API key.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="A new key that lives outside Google Cloud" risk=readonly
GCPAuditLogs
| where MethodName matches regex @"(?i)(CreateServiceAccountKey|UploadServiceAccountKey|storage\.hmacKeys\.create|ApiKeys\.CreateKey)$"
| where tostring(Status.code) in ("", "0")
| extend CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Keys = count(), Methods = make_set(MethodName), Resources = make_set(GCPResourceName, 25) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

Filter for the Logs Explorer.

```text title="A new key that lives outside Google Cloud" risk=readonly
log_id("cloudaudit.googleapis.com/activity")
protoPayload.methodName=~"(CreateServiceAccountKey|UploadServiceAccountKey|storage[.]hmacKeys[.]create|ApiKeys[.]CreateKey)$"
NOT protoPayload.status.code>0
```

---

### One account that acts as several others

Mandiant saw attackers take tokens for stronger accounts, and then the secrets those could read.[^gcp-r-llmjack]

- **Severity:** High. **MITRE ATT&CK:** T1548.
- **Needs data access logs.** Google leaves them off by default.
- **A real hit:** Tokens or signatures asked for in the name of three or more service accounts, granted or refused.
- **Often harmless:** Terraform and similar tools that act as one account per environment.
- **Next:** [Attack 3](#/gs3), and [G2](#/g2) for the right that allows it.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="One account that acts as several others" risk=readonly
GCPAuditLogs
| where ServiceName == "iamcredentials.googleapis.com" and MethodName matches regex @"(GenerateAccessToken|GenerateIdToken|SignJwt|SignBlob)$"
| extend CallerIp = tostring(RequestMetadata.callerIp), Target = extract(@"serviceAccounts/([^/:]+)", 1, coalesce(tostring(Request.name), GCPResourceName))
| summarize TimeGenerated = max(TimeGenerated), Tries = count(), Refused = countif(tostring(Status.code) == "7"), Accounts = dcount(Target), Names = make_set(Target, 50), CallerIp = take_any(CallerIp) by PrincipalEmail
| where Accounts >= 3
```

#### [Google Cloud](#tab/google)

SQL for Observability Analytics.

```sql title="One account that acts as several others" risk=readonly
WITH asked AS (
  SELECT timestamp, proto_payload.audit_log.authentication_info.principal_email AS who, proto_payload.audit_log.status.code AS code,
         REGEXP_EXTRACT(COALESCE(JSON_VALUE(proto_payload.audit_log.request, '$.name'), proto_payload.audit_log.resource_name), r'serviceAccounts/([^/:]+)') AS target
  FROM `YOUR_PROJECT.YOUR_LINKED_DATASET._AllLogs`
  WHERE proto_payload.audit_log.service_name = 'iamcredentials.googleapis.com'
    AND REGEXP_CONTAINS(proto_payload.audit_log.method_name, r'(GenerateAccessToken|GenerateIdToken|SignJwt|SignBlob)$'))
SELECT who, MAX(timestamp) AS last_seen, COUNT(*) AS tries, COUNTIF(code = 7) AS refused, COUNT(DISTINCT target) AS accounts, ARRAY_AGG(DISTINCT target IGNORE NULLS) AS names
FROM asked
GROUP BY who
HAVING COUNT(DISTINCT target) >= 3
```

---

### A strong role handed out

These roles open a whole project, or let somebody act as other accounts.

- **Severity:** High. **MITRE ATT&CK:** T1098.
- **A real hit:** Owner, Editor, or a role that manages accounts, tokens or rights, given to anyone.
- **Often harmless:** Setting up a new project. Google's own service agents get roles when you switch on a service.
- **Next:** Take the role away with [G2](#/g2), and look for a new key of the same account.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="A strong role handed out" risk=readonly
GCPAuditLogs
| where MethodName contains "SetIamPolicy" and tostring(Status.code) in ("", "0")
| mv-expand Change = coalesce(ServiceData.policyDelta.bindingDeltas, Metadata.policyDelta.bindingDeltas)
| extend Role = tostring(Change.role), Member = tostring(Change.member), CallerIp = tostring(RequestMetadata.callerIp)
| where Change.action == "ADD" and Role in ("roles/owner", "roles/editor", "roles/resourcemanager.organizationAdmin", "roles/resourcemanager.projectIamAdmin", "roles/resourcemanager.folderIamAdmin", "roles/iam.securityAdmin", "roles/iam.serviceAccountAdmin", "roles/iam.serviceAccountKeyAdmin", "roles/iam.serviceAccountTokenCreator")
| where not(Member matches regex @"@(gcp-sa-[a-z0-9-]+|[a-z0-9.-]*system)\.(iam\.)?gserviceaccount\.com$")
| summarize TimeGenerated = max(TimeGenerated), Roles = make_set(Role), Members = make_set(Member, 25), Resources = make_set(GCPResourceName, 25) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

SQL for Observability Analytics.

```sql title="A strong role handed out" risk=readonly
SELECT timestamp, proto_payload.audit_log.authentication_info.principal_email AS who, JSON_VALUE(change, '$.member') AS member, JSON_VALUE(change, '$.role') AS role, proto_payload.audit_log.resource_name AS resource
FROM `YOUR_PROJECT.YOUR_LINKED_DATASET._AllLogs`,
     UNNEST(JSON_QUERY_ARRAY(proto_payload.audit_log.service_data, '$.policyDelta.bindingDeltas')) AS change
WHERE JSON_VALUE(change, '$.action') = 'ADD'
  AND JSON_VALUE(change, '$.role') IN ('roles/owner', 'roles/editor', 'roles/resourcemanager.organizationAdmin', 'roles/resourcemanager.projectIamAdmin', 'roles/resourcemanager.folderIamAdmin', 'roles/iam.securityAdmin', 'roles/iam.serviceAccountAdmin', 'roles/iam.serviceAccountKeyAdmin', 'roles/iam.serviceAccountTokenCreator')
  AND NOT REGEXP_CONTAINS(JSON_VALUE(change, '$.member'), r'@(gcp-sa-[a-z0-9-]+|[a-z0-9.-]*system)\.(iam\.)?gserviceaccount\.com$')
```

---

### Something opened to everyone

The attacker in the April 2026 case opened a service to everyone, so that it needed no account afterwards.[^gcp-r-tracker]

- **Severity:** High. **MITRE ATT&CK:** T1098.
- **A real hit:** A right for `allUsers` or `allAuthenticatedUsers`. The second one is everybody with a Google account.
- **Often harmless:** Public websites and public downloads. List those by name.
- **Next:** [Attack 8](#/gs8) for Cloud Run, [attack 9](#/gs9) for buckets, and [G4](#/g4) to close it.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Something opened to everyone" risk=readonly
GCPAuditLogs
| where MethodName matches regex @"(?i)setIam(Policy|Permissions)$" and tostring(Status.code) in ("", "0")
| extend Added = tostring(coalesce(ServiceData.policyDelta.bindingDeltas, Metadata.policyDelta.bindingDeltas)), Asked = tostring(Request.policy)
| where Added matches regex @"""ADD""[^}]*""all(Authenticated)?Users""|""all(Authenticated)?Users""[^}]*""ADD""" or (isempty(Added) and Asked matches regex @"""all(Authenticated)?Users""")
| extend CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Resources = make_set(GCPResourceName, 50), Services = make_set(ServiceName) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

Filter for the Logs Explorer.

```text title="Something opened to everyone" risk=readonly
log_id("cloudaudit.googleapis.com/activity")
protoPayload.methodName=~"(?i)setIam(Policy|Permissions)$"
NOT protoPayload.status.code>0
(protoPayload.serviceData.policyDelta.bindingDeltas.member=("allUsers" OR "allAuthenticatedUsers") AND protoPayload.serviceData.policyDelta.bindingDeltas.action="ADD") OR protoPayload.request.policy.bindings.members=("allUsers" OR "allAuthenticatedUsers")
```

---

### Logs switched off or sent elsewhere

A deleted sink cuts Sentinel off at once. Google keeps the admin log for 400 days, so you can still read it there.[^gcp-r-retention]

- **Severity:** High. **MITRE ATT&CK:** T1562.
- **A real hit:** A sink, exclusion or log bucket that was changed or deleted, or audit logging taken away from a service.
- **Often harmless:** Changes by the team that runs your logging.
- **Next:** Put it back, then read the gap in the project itself. [Attack 12](#/gs12).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Logs switched off or sent elsewhere" risk=readonly
GCPAuditLogs
| extend AuditOff = tostring(ServiceData.policyDelta.auditConfigDeltas) has "REMOVE"
| where (ServiceName == "logging.googleapis.com" and MethodName matches regex @"(DeleteSink|UpdateSink|CreateExclusion|UpdateExclusion|DeleteBucket|UpdateBucket|DeleteLog)$") or AuditOff
| extend CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Tries = count(), Refused = countif(tostring(Status.code) == "7"), Methods = make_set(MethodName), Resources = make_set(GCPResourceName, 25) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

Filter for the Logs Explorer.

```text title="Logs switched off or sent elsewhere" risk=readonly
log_id("cloudaudit.googleapis.com/activity")
(protoPayload.serviceName="logging.googleapis.com" AND protoPayload.methodName=~"(DeleteSink|UpdateSink|CreateExclusion|UpdateExclusion|DeleteBucket|UpdateBucket|DeleteLog)$") OR protoPayload.serviceData.policyDelta.auditConfigDeltas.action="REMOVE"
```

---

### Many secrets read by one account

Mandiant names secrets as the step after the first token.[^gcp-r-llmjack]

- **Severity:** High. **MITRE ATT&CK:** T1555.
- **Needs data access logs.** Google leaves them off by default.
- **A real hit:** Ten or more different secrets.
- **Often harmless:** Deployment and backup jobs. They read the same list every time.
- **Next:** What it read is your list for new secrets. [Attack 3](#/gs3).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Many secrets read by one account" risk=readonly
GCPAuditLogs
| where ServiceName == "secretmanager.googleapis.com" and MethodName endswith "AccessSecretVersion" and tostring(Status.code) in ("", "0")
| extend Secret = extract(@"(projects/[^/]+/secrets/[^/]+)", 1, GCPResourceName), CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Reads = count(), Secrets = dcount(Secret), Names = make_set(Secret, 200), CallerIp = take_any(CallerIp) by PrincipalEmail
| where Secrets >= 10
```

#### [Google Cloud](#tab/google)

SQL for Observability Analytics.

```sql title="Many secrets read by one account" risk=readonly
WITH reads AS (
  SELECT timestamp, proto_payload.audit_log.authentication_info.principal_email AS who, REGEXP_EXTRACT(proto_payload.audit_log.resource_name, r'(projects/[^/]+/secrets/[^/]+)') AS secret
  FROM `YOUR_PROJECT.YOUR_LINKED_DATASET._AllLogs`
  WHERE proto_payload.audit_log.service_name = 'secretmanager.googleapis.com'
    AND ENDS_WITH(proto_payload.audit_log.method_name, 'AccessSecretVersion')
    AND COALESCE(proto_payload.audit_log.status.code, 0) = 0)
SELECT who, MAX(timestamp) AS last_seen, COUNT(*) AS reads, COUNT(DISTINCT secret) AS secrets, ARRAY_AGG(DISTINCT secret IGNORE NULLS) AS names
FROM reads
GROUP BY who
HAVING COUNT(DISTINCT secret) >= 10
```

---

### An SSH key or start script put on machines

One change to the project's metadata opens every machine in it that takes project keys.[^gcp-r-ssh]

- **Severity:** High. **MITRE ATT&CK:** T1098.
- **A real hit:** The words `ssh-keys` or `startup-script` among the changed names. The log leaves out the values.[^gcp-r-compute-log]
- **Often harmless:** `gcloud compute ssh` adds a key each time somebody connects from a new computer.
- **Next:** [Attack 4](#/gs4), and [G3](#/g3) for the machines.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="An SSH key or start script put on machines" risk=readonly
GCPAuditLogs
| where ServiceName == "compute.googleapis.com" and MethodName matches regex @"(setCommonInstanceMetadata|instances\.setMetadata)$" and tostring(Status.code) in ("", "0")
| extend Changed = strcat(tostring(Metadata.projectMetadataDelta), tostring(Metadata.instanceMetadataDelta)), CallerIp = tostring(RequestMetadata.callerIp)
| where Changed has_any ("ssh-keys", "sshKeys", "startup-script", "startup-script-url", "windows-startup-script-ps1", "windows-startup-script-url")
| summarize TimeGenerated = max(TimeGenerated), Changes = count(), Resources = make_set(GCPResourceName, 50), Changed = make_set(Changed, 10) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

Filter for the Logs Explorer.

```text title="An SSH key or start script put on machines" risk=readonly
log_id("cloudaudit.googleapis.com/activity")
protoPayload.methodName=~"(setCommonInstanceMetadata|instances[.]setMetadata)$"
protoPayload.metadata.projectMetadataDelta.addedMetadataKeys=~"(ssh-?keys|startup-script)" OR protoPayload.metadata.projectMetadataDelta.modifiedMetadataKeys=~"(ssh-?keys|startup-script)" OR protoPayload.metadata.instanceMetadataDelta.addedMetadataKeys=~"(ssh-?keys|startup-script)" OR protoPayload.metadata.instanceMetadataDelta.modifiedMetadataKeys=~"(ssh-?keys|startup-script)"
```

---

### Google Cloud told to trust somebody outside

A new identity provider lets an outside account in without a key that you could switch off.[^gcp-r-wif]

- **Severity:** High. **MITRE ATT&CK:** T1098.
- **A real hit:** A new or changed provider in a workload or workforce identity pool.
- **Often harmless:** New pipelines. Check the issuer against your own.
- **Next:** [Attack 11](#/gs11).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Google Cloud told to trust somebody outside" risk=readonly
GCPAuditLogs
| where MethodName matches regex @"(Create|Update|Undelete)(WorkloadIdentityPoolProvider|WorkforcePoolProvider)$" and tostring(Status.code) in ("", "0")
| extend CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Methods = make_set(MethodName), Resources = make_set(GCPResourceName, 25), Request = take_any(tostring(Request)) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

Filter for the Logs Explorer.

```text title="Google Cloud told to trust somebody outside" risk=readonly
log_id("cloudaudit.googleapis.com/activity")
protoPayload.methodName=~"(Create|Update|Undelete)(WorkloadIdentityPoolProvider|WorkforcePoolProvider)$"
NOT protoPayload.status.code>0
```

---

### A guard rail of the organization taken down

Organization policies forbid new keys and public buckets. The attacker has to lift them first.[^gcp-r-defaults]

- **Severity:** Medium. **MITRE ATT&CK:** T1562.
- **A real hit:** A changed or deleted organization policy, above all one with `serviceAccountKey`, `publicAccessPrevention` or `allowedPolicyMemberDomains` in its name.
- **Often harmless:** Planned exceptions for one project.
- **Next:** Look for what the same account did in the next hour.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="A guard rail of the organization taken down" risk=readonly
GCPAuditLogs
| where MethodName matches regex @"(OrgPolicy\.(DeletePolicy|UpdatePolicy|CreatePolicy)|(Set|Clear)OrgPolicy(V1)?)$" and tostring(Status.code) in ("", "0")
| extend CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Methods = make_set(MethodName), Policies = make_set(GCPResourceName, 25), Request = take_any(tostring(Request)) by ProjectId, PrincipalEmail, CallerIp
```

#### [Google Cloud](#tab/google)

Filter for the Logs Explorer.

```text title="A guard rail of the organization taken down" risk=readonly
log_id("cloudaudit.googleapis.com/activity")
protoPayload.methodName=~"(OrgPolicy[.](DeletePolicy|UpdatePolicy|CreatePolicy)|(Set|Clear)OrgPolicy(V1)?)$"
NOT protoPayload.status.code>0
```

---

### Data deleted in a row

Mass deletion in minutes is reported in Azure.[^storm3168] In Google Cloud it's our inference.

- **Severity:** High. **MITRE ATT&CK:** T1485.
- **A real hit:** Five or more buckets, disks, snapshots, databases or clusters, or a single project or encryption key.
- **Often harmless:** Test projects that a pipeline tears down.
- **Next:** A deleted project can be brought back for 30 days.[^gcp-r-projects] [Attack 12](#/gs12).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Data deleted in a row" risk=readonly
GCPAuditLogs
| where tostring(Status.code) in ("", "0") and isnotempty(PrincipalEmail)
| extend Final = MethodName matches regex @"(DeleteProject|DestroyCryptoKeyVersion)$"
| where Final or MethodName matches regex @"(?i)(storage\.buckets\.delete|compute\.(disks|snapshots|instances|images)\.delete|cloudsql\.(instances|backupRuns)\.delete|DatasetService\.DeleteDataset|ClusterManager\.DeleteCluster|DeleteSecret|DeleteDatabase)$"
| extend CallerIp = tostring(RequestMetadata.callerIp)
| summarize TimeGenerated = max(TimeGenerated), Deleted = dcount(GCPResourceName), Finals = countif(Final), Methods = make_set(MethodName), Names = make_set(GCPResourceName, 100), CallerIp = take_any(CallerIp) by PrincipalEmail
| where Deleted >= 5 or Finals > 0
```

#### [Google Cloud](#tab/google)

SQL for Observability Analytics.

```sql title="Data deleted in a row" risk=readonly
WITH gone AS (
  SELECT timestamp, proto_payload.audit_log.authentication_info.principal_email AS who, proto_payload.audit_log.resource_name AS name,
         REGEXP_CONTAINS(proto_payload.audit_log.method_name, r'(DeleteProject|DestroyCryptoKeyVersion)$') AS final
  FROM `YOUR_PROJECT.YOUR_LINKED_DATASET._AllLogs`
  WHERE COALESCE(proto_payload.audit_log.status.code, 0) = 0
    AND REGEXP_CONTAINS(proto_payload.audit_log.method_name, r'(?i)(DeleteProject|DestroyCryptoKeyVersion|storage\.buckets\.delete|compute\.(disks|snapshots|instances|images)\.delete|cloudsql\.(instances|backupRuns)\.delete|DatasetService\.DeleteDataset|ClusterManager\.DeleteCluster|DeleteSecret|DeleteDatabase)$'))
SELECT who, MAX(timestamp) AS last_seen, COUNT(DISTINCT name) AS deleted, COUNTIF(final) AS finals, ARRAY_AGG(DISTINCT name IGNORE NULLS) AS names
FROM gone
WHERE who IS NOT NULL
GROUP BY who
HAVING COUNT(DISTINCT name) >= 5 OR COUNTIF(final) > 0
```

---

## After an alert

1. Go to [the first 15 minutes for Google Cloud](#/gcp-first15). Keep the row, because it has the account and the project.
2. Run the hunts of [attack 1](#/gs1) for the same account over 30 days.
3. Cut, then [check that they're really out](#/gcp-prove).

## What these rules miss

- **Projects you didn't connect.** Collect at the organization, not project by project.
- **Slow attackers.** Each rule counts within two hours.
- **What happens on the machine.** The audit log sees a changed start script, not what it did.
- **Hidden callers.** Google leaves the account name out of some refused calls, and the rules for refusals skip those.

## How they were tested

The KQL ran on Microsoft's Kusto emulator. Each rule had to find the planted attacker and nobody else, with near misses in the same table.

The Google versions had a weaker test. The SQL was translated and ran on another engine, DuckDB. The filters ran on a small reader that was written from Google's description of the language. **Neither ran on Google's own software.** Run them once on your logs before you trust the silence.

The import file was compared with Microsoft's published format, and not imported.
