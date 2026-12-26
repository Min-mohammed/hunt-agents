---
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
2. Download [sentinel-gcp.json](@raw@/detections/sentinel-gcp.json). In Microsoft Sentinel, open **Analytics**, then **Import**, and pick the file. The import is a preview.[^det-import]
3. Every rule arrives **switched off**. Open one, run its query over 30 days, set the number, and exclude what you know.
4. Switch it on. It runs every hour over the last two hours, because the logs can be late.

You can also [open the file in the Azure portal](@deploy@/detections/sentinel-gcp.json) and enter the name of the workspace.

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

@rules@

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
