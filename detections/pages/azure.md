---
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

1. Download [sentinel-azure.json](@raw@/detections/sentinel-azure.json). It holds all ten rules.
2. In Microsoft Sentinel, open **Analytics**, then **Import**, and pick the file. The import is a preview.[^det-import]
3. Every rule arrives **switched off**. Open one, run its query over 30 days, set the number, and exclude what you know.
4. Switch it on. It runs every hour over the last two hours, because the logs can be late. So the same event can raise an alert in two runs.[^det-schedule] Compare the times in the row before you decide that it happened again.

In the Azure portal, alerts for the same account, or for websites the same address, join one incident for 24 hours. In the Defender portal, Defender decides how to group them, and may do it differently.[^det-grouping]

The rules put the caller into the account's `FullName`, a field that Microsoft keeps only for old rules.[^det-entities] For an application the caller is an ID and not a name, so don't count on Sentinel to link it to the same application in other alerts. Search for the ID yourself.

If the import complains about a table, connect that log first: **Azure Activity**, and the Key Vault diagnostic setting that writes to its own table. The rule for websites reads the logs of App Service, Application Gateway (in its own table) and IIS, whichever you have.

You need Microsoft Sentinel Contributor. You can also [open the file in the Azure portal](@deploy@/detections/sentinel-azure.json) and enter the name of the workspace.

---

## The rules

@rules@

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
