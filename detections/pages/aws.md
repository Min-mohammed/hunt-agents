---
id: aws-detections
path: /aws/detections
title: "Automatic alerts for AWS (detections)"
nav: Automatic alerts
group: Find the attacker
env: aws
slot: detections
desc: Thirteen rules that search CloudTrail, the log of AWS, on a schedule and warn you. For Microsoft Sentinel, the Defender portal and Amazon Athena.
---

A [hunt](#/hunts) looks back when you ask it to. A detection runs on a schedule and calls you. All thirteen read CloudTrail, and each comes in two languages.

> [!IMPORTANT]
> These rules were tested on query engines with made-up logs and on one published sample, not in a real AWS account or Sentinel workspace. Run each by hand over 30 days first, and set the numbers to fit.

## Pick your tool

| You have | Use | Why |
| --- | --- | --- |
| Microsoft Sentinel | The **Sentinel and Defender** version | The table `AWSCloudTrail` holds who, from where and what. It can also raise the alert[^det-connect-aws] |
| Sentinel, connected to the Defender portal | The same version, in advanced hunting | You see AWS next to your Defender data, and can save it as a custom detection[^xdr-sentinel][^det-custom] |
| Defender XDR without Sentinel | One rule, on [the Azure page](#/detections/where-each-cloud-can-be-watched) | What reaches the Defender table from AWS isn't documented well enough for more |
| Only AWS | The **Athena** version | It reads the files that your trail already writes. CloudTrail Lake takes no new customers since 31 May 2026[^det-lake] |

**GuardDuty as an extra.** Amazon has ready-made custom detection rules in GuardDuty, for example for logs that are deleted or images that are shared. Each can run dry for 14 days first.[^det-guardduty] They don't replace the counting rules here.

## Put them on a schedule

#### [Sentinel and Defender](#tab/sentinel)

**All at once, in Sentinel**

1. Connect CloudTrail with the **Amazon Web Services S3** connector, and wait until `AWSCloudTrail` has rows.[^det-connect-aws]
2. Download [sentinel-aws.json](@raw@/detections/sentinel-aws.json). In Microsoft Sentinel, open **Analytics**, then **Import**, and pick the file. The import is a preview.[^det-import]
3. Every rule arrives **switched off**. Open one, run its query over 30 days, set the number, and exclude what you know.
4. Switch it on. It runs every hour over the last two hours, because the logs can be late.

You can also [open the file in the Azure portal](@deploy@/detections/sentinel-aws.json) and enter the name of the workspace.

**One by one, in the Defender portal**

1. Open **Investigation & response**, **Hunting**, **Advanced hunting**. Paste the query, and set the time picker.
2. Run it, then select **Create detection rule**. Hourly is a good start.
3. Map the account to `UserIdentityArn` and the address to `SourceIpAddress`. For Sentinel tables you do this by hand.[^det-custom]

#### [Athena](#tab/athena)

1. In Athena, create the table `cloudtrail_logs_pp` with the statement from Amazon's page.[^det-athena] Put in your bucket.
2. **That table covers one account and one region.** Make one for each region that you use, and for each account, or the rule is blind there.
3. Paste a query and run it. It looks at the last two hours. For a first look, change both `'2' HOUR` to `'30' DAY`.
4. Amazon describes how to run a query on a schedule with a Lambda function and EventBridge.[^det-athena-plan] **Athena doesn't alert by itself.** The function has to read the result and send a message if there is a row.

Athena bills by the data it reads. The first condition in each query limits it to the last days.

---

## The rules

@rules@

## After an alert

1. Go to [the first 15 minutes for AWS](#/aws-first15). Keep the row, because it has the key and the role.
2. Run the hunts of [attack 1](#/as1) for the same identity over 30 days.
3. Cut, then [check that they're really out](#/aws-prove).

## What these rules miss

- **Data events.** Reads from S3 aren't in CloudTrail unless you switch data events on, so no rule here counts them. [Set up your access and tools](#/aws-prepare) has the settings.
- **Single sign-on.** Four rules look only at users' keys and machines' roles, because people make the same changes every day through single sign-on. A stolen browser session passes them.
- **Slow attackers.** Each rule counts within two hours.
- **What happens on the machine.** CloudTrail sees that a command was sent, not what it did.

## How they were tested

The KQL ran on Microsoft's Kusto emulator and the SQL on Trino, the engine that Athena is built on. Each version had to find the planted attacker and nobody else, with near misses in the same table.

Then the KQL ran over 4,950 labelled events of a real intrusion that ThreatDefence published, hour by hour.[^det-td] Six rules found the attacker there. The only alerts on anybody else came from three commands that the responders sent. The other seven stayed silent: the sample has no such successful events, and the search words that one rule needs were blacked out.

None of them ran in a real account or workspace. The import file was compared with Microsoft's published format, and not imported.

ThreatDefence's own rules gave us some of the event names.[^det-td]
