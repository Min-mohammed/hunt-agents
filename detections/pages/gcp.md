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
| Only Google Cloud, and something is counted | The **SQL** version | A log alert can't count. SQL in Observability Analytics can, and it can raise an alert on the result[^det-gcp-sql-alert] |

## Switch on the logs first

Three rules need **data access logs**, and Google leaves them off by default: the refusals, the acting as other accounts, and the secrets. They say so below. [Set up your access and tools](#/gcp-prepare) has the settings. Without them, those rules stay silent, and that looks the same as good news.

## Put them on a schedule

#### [Sentinel and Defender](#tab/sentinel)

**All at once, in Sentinel**

1. Install the **Google Cloud Platform Audit Logs** solution from the Content hub. Connect the audit logs with its **GCP Pub/Sub Audit Logs** connector, and wait until `GCPAuditLogs` has rows.[^det-connect-gcp]
2. Download [sentinel-gcp.json](@raw@/detections/sentinel-gcp.json). In Microsoft Sentinel, open **Analytics**, then **Import**, and pick the file. The import is a preview.[^det-import]
3. Every rule arrives **switched off**. Open one, run its query over 30 days, set the number, and exclude what you know.
4. Switch it on. It runs every hour over the last two hours, because the logs can be late.

You can also [open the file in the Azure portal](@deploy@/detections/sentinel-gcp.json) and enter the name of the workspace.

**One by one, in the Defender portal**

1. Open **Investigation & response**, **Hunting**, **Advanced hunting**. Paste the query, and set the time picker.
2. Run it, then select **Create detection rule**. Hourly is a good start.
3. Map the account to `Who` and the address to `CallerIp`. For Sentinel tables you do this by hand.[^det-custom]

#### [Google Cloud](#tab/google)

**A filter**

1. Open **Logging**, **Logs Explorer**, and choose the project. Paste the filter and run it over 30 days.
2. Select **Create log alert** in the results. Name it, set the time between notifications, and choose who gets them.[^det-gcp-log-alert] One policy raises at most 20 alerts a day, so filter out the noise first.[^det-gcp-log-limits]
3. Repeat it in each project. A log alert can't see entries that belong to a folder or to the organization itself.[^det-gcp-log-limits] [What these rules miss](#/gcp-detections/what-these-rules-miss) says which rules that touches. Entries that an exclusion drops never reach the alert.

**A SQL query**

1. Upgrade two log buckets to Observability Analytics, and link a BigQuery dataset to each.[^det-gcp-sql-alert] `_Required` holds the admin activity logs, and `_Default` holds the data access logs.[^gcp-r-logbuckets] With only one of them, some of these rules never find anything.
2. Put your project where the query says `YOUR_PROJECT`, and the two datasets where it says `YOUR_REQUIRED_DATASET` and `YOUR_DEFAULT_DATASET`.
3. Run it on BigQuery, then create the alert from the results: every two hours, if there is at least one row. Each run reads only what arrived since the last run, so the schedule is also the window.[^det-gcp-sql-alert] Every hour is faster, but then the numbers count one hour. The query has no time filter on purpose.
4. The query for refusals reads both datasets. Google's page doesn't say whether one alert may do that. If it won't, make one alert for each.
5. These runs are billed as BigQuery queries.

---

## The rules

@rules@

## After an alert

1. Go to [the first 15 minutes for Google Cloud](#/gcp-first15). Keep the row, because it has the account and the project.
2. Run the hunts of [attack 1](#/gs1) for the same account over 30 days.
3. Cut, then [check that they're really out](#/gcp-prove).

## What these rules miss

- **Projects you didn't connect.** Collect at the organization, not project by project.
- **The organization itself, in Google's own tools.** An organization policy, a workforce pool, an organization sink or a right given on a folder can be changed above your projects. A log alert can't see those entries, and the SQL reads only the buckets that you linked. Use Sentinel with an organization sink for them.
- **Slow attackers.** Each rule counts within two hours, or within one run of a SQL alert.
- **The cut that silences Sentinel.** The entry about a deleted sink, topic or subscription may have to travel through the very thing that was deleted. We found nothing from Google on whether it still arrives. Set up the Logs Explorer filter of that rule as well, and an alert for when `GCPAuditLogs` gets no rows for an hour.
- **A Cloud Run service opened without a right.** Google recommends making a service public by switching off its invoker check, and then no policy names `allUsers`.[^gcp-r-run-public] No rule here sees that. [Attack 8](#/gs8) has a Logs Explorer filter for it, which looks for `invokerIamDisabled`, `invoker_iam_disabled` and the annotation `run.googleapis.com/invoker-iam-disabled`, but we haven't seen a real log entry of this kind, so an empty answer doesn't rule it out. Look at the services themselves too: search for `invoker-iam-disabled` in what `gcloud run services describe SERVICE --region REGION --format=yaml` prints.
- **An account in a project that is named like Google's own.** The rule for strong roles leaves out every account whose address ends in `@gcp-sa-<name>.iam.gserviceaccount.com` or in `@compute-system.iam.gserviceaccount.com`, because Google's service agents have such addresses. Google's rules for a project ID name `google` and `ssl` as strings you can't use, and don't mention `gcp-sa-`.[^det-gcp-project-id] We haven't tried to make such a project. To be sure, take that line out of the rule and live with the alerts for Google's agents.
- **Deleted files.** Only the deletion of a whole bucket is in the admin log. Deleted files show only with data access logs for Cloud Storage.[^gcp-r-storage-log]
- **What happens on the machine.** The audit log sees a changed start script, not what it did.
- **Hidden callers.** Google sometimes leaves the caller's email address out. For somebody from an outside identity provider the rules use the name in `principalSubject` instead.[^det-gcp-caller] The four rules that count per account skip a caller with neither.

## How they were tested

The KQL ran on Microsoft's Kusto emulator. Each rule had to find the planted attacker and nobody else, with near misses in the same table.

The Google versions had a weaker test. The SQL was translated and ran on another engine, DuckDB. The filters ran on a small reader that was written from Google's description of the language. **Neither ran on Google's own software.** Run them once on your logs before you trust the silence.

The import file was compared with Microsoft's published format, and not imported.
