---
# Written by scripts/detections.mjs. Change detections/aws.yaml or detections/pages/aws.md instead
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

1. Connect CloudTrail with the **Amazon Web Services S3** connector, and wait until `AWSCloudTrail` has rows.[^det-connect-aws] The trail has to cover all regions: one that covers a single region gets no IAM events, unless that region is `us-east-1`.[^aws-ct-global]
2. Download [sentinel-aws.json](https://raw.githubusercontent.com/Min-mohammed/hunt-agents/main/detections/sentinel-aws.json). In Microsoft Sentinel, open **Analytics**, then **Import**, and pick the file. The import is a preview.[^det-import]
3. Every rule arrives **switched off**. Open one, run its query over 30 days, set the number, and exclude what you know.
4. Switch it on. It runs every hour over the last two hours, because the logs can be late.

You can also [open the file in the Azure portal](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2FMin-mohammed%2Fhunt-agents%2Fmain%2Fdetections%2Fsentinel-aws.json) and enter the name of the workspace.

**One by one, in the Defender portal**

1. Open **Investigation & response**, **Hunting**, **Advanced hunting**. Paste the query, and set the time picker.
2. Run it, then select **Create detection rule**. Hourly is a good start. Set **Lookback** to two hours, as in the import file.[^det-custom]
3. Map the account to `UserIdentityArn` and the address to `SourceIpAddress`. For Sentinel tables you do this by hand.[^det-custom]

#### [Athena](#tab/athena)

1. In Athena, create the table `cloudtrail_logs_pp` with the statement from Amazon's page.[^det-athena] Put in your bucket, your account ID and the region, each in both places, and your own start date.
2. **That table covers one account and one region.** Always make one for `us-east-1`, because AWS records IAM events there.[^aws-ct-global] Then make one for every other region that is switched on, also those that you don't use, and do the same for each account. Give each table its own name, and put that name in the query. Without a table, the rule is blind there.
3. Paste a query and run it. It looks at the last two hours. For a first look, change both `'2' HOUR` to `'30' DAY`.
4. Amazon describes how to run a query on a schedule with a Lambda function and EventBridge.[^det-athena-plan] **Athena doesn't alert by itself.** The function has to read the result and send a message if there is a row.

Athena bills by the data it reads. The first condition in each query limits it to the last days.

---

## The rules

### ARTEX by name in AWS

AWS lists the tool's names on key pairs, machines, roles and role sessions, and in user agents.[^aws-artex]

- **Severity:** High. **MITRE ATT&CK:** T1059.
- **A real hit:** Any hit. Look at what the same key did before and after.
- **Often harmless:** Your own tests, and a workload whose name happens to start the same way. Most calls of the agent carry an ordinary user agent, so no hit proves nothing.
- **Next:** [Attack 1](#/as1), then [A1](#/a1) for a key or [A2](#/a2) for a role.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="ARTEX by name in AWS" risk=readonly
AWSCloudTrail
| where UserAgent matches regex @"(?i)(^|[\s/(;\[])art(e)?x([-_/ \d]|$)"
    or UserIdentityArn matches regex @"(?i)/art(e)?x"
    or RequestParameters matches regex @"(?i)"":\s*""(arn:[^""]*[/:])?art(e)?x"
| summarize TimeGenerated = max(TimeGenerated), Calls = count(), Refused = countif(isnotempty(ErrorCode)), Events = make_set(EventName, 50), Agents = make_set(UserAgent, 10), Sample = take_any(RequestParameters) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="ARTEX by name in AWS" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress,
       max(eventtime) AS last_seen, count(*) AS calls, array_agg(DISTINCT eventname) AS events, array_agg(DISTINCT useragent) AS agents
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND (regexp_like(useragent, '(?i)(^|[\s/(;\[])art(e)?x([-_/ \d]|$)')
    OR regexp_like(useridentity.arn, '(?i)/art(e)?x')
    OR regexp_like(requestparameters, '(?i)":\s*"(arn:[^"]*[/:])?art(e)?x'))
GROUP BY 1, 2, 3, 4
```

---

### One identity, refused all over your account

An agent with a new key probes many permissions fast. In one attack, Google counted 27 events in 23 seconds.[^gtig]

- **Severity:** High. **MITRE ATT&CK:** T1580.
- **A real hit:** Refusals or dry runs in five or more services and for ten or more kinds of call. `DryRunsAllowed` counts the dry runs that AWS would have let through, so the identity can do those.
- **Often harmless:** A person who clicks through the console with a narrow role, and inventory tools with too few rights. Exclude those by role.
- **Next:** [Attack 1](#/as1). If it's a machine's role, go to [attack 2](#/as2).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="One identity, refused all over your account" risk=readonly
AWSCloudTrail
| where ErrorCode has_any ("AccessDenied", "AccessDeniedException", "UnauthorizedOperation", "Client.UnauthorizedOperation", "DryRunOperation", "Client.DryRunOperation")
| where UserIdentityType != "AWSService" and isempty(UserIdentityInvokedBy)
| summarize TimeGenerated = max(TimeGenerated), Refused = countif(ErrorCode !has "DryRunOperation"), DryRunsAllowed = countif(ErrorCode has "DryRunOperation"), Services = dcount(EventSource), Kinds = dcount(EventName), Events = make_set(EventName, 50), Agents = make_set(UserAgent, 5), SourceIpAddress = take_any(SourceIpAddress), Addresses = make_set(SourceIpAddress, 10) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId
| where Services >= 5 and Kinds >= 10
```

#### [Athena](#tab/athena)

```sql title="One identity, refused all over your account" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, max(eventtime) AS last_seen,
       count_if(errorcode NOT LIKE '%DryRunOperation') AS refused, count_if(errorcode LIKE '%DryRunOperation') AS dry_runs_allowed,
       count(DISTINCT eventsource) AS services, count(DISTINCT eventname) AS kinds, array_agg(DISTINCT sourceipaddress) AS addresses
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND regexp_like(errorcode, 'AccessDenied|UnauthorizedOperation|DryRunOperation')
  AND useridentity.type <> 'AWSService' AND useridentity.invokedby IS NULL
GROUP BY 1, 2, 3
HAVING count(DISTINCT eventsource) >= 5 AND count(DISTINCT eventname) >= 10
```

---

### One role name after another

AWS lists tries on many role names as typical of agentic attack frameworks.[^aws-artex]

- **Severity:** High. **MITRE ATT&CK:** T1078.
- **A real hit:** Five or more different roles refused to one identity.
- **Often harmless:** Security scanners that go through all your accounts. They ask for the same role name in each account.
- **Next:** Check if one of them said yes, in the hunt [One key, many services](#/as1/hunt-aws-burst).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="One role name after another" risk=readonly
AWSCloudTrail
| where EventSource == "sts.amazonaws.com" and EventName == "AssumeRole" and isnotempty(ErrorCode)
| extend Role = coalesce(tostring(parse_json(RequestParameters).roleArn), extract(@"on resource: (\S+)", 1, ErrorMessage))
| extend RoleName = extract(@"([^/]+)$", 1, Role)
| where isnotempty(RoleName)
| summarize TimeGenerated = max(TimeGenerated), Tries = count(), Roles = dcount(RoleName), Names = make_set(RoleName, 100), SourceIpAddress = take_any(SourceIpAddress), Addresses = make_set(SourceIpAddress, 10) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId
| where Roles >= 5
```

#### [Athena](#tab/athena)

```sql title="One role name after another" risk=readonly
WITH tried AS (
  SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, eventtime, sourceipaddress,
         regexp_extract(coalesce(json_extract_scalar(requestparameters, '$.roleArn'), regexp_extract(errormessage, 'on resource: (\S+)', 1)), '([^/]+)$', 1) AS role_name
  FROM cloudtrail_logs_pp
  WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
    AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
    AND eventsource = 'sts.amazonaws.com' AND eventname = 'AssumeRole' AND errorcode IS NOT NULL)
SELECT recipientaccountid, who, key_id, max(eventtime) AS last_seen, count(*) AS tries, count(DISTINCT role_name) AS roles,
       array_agg(DISTINCT role_name) AS names, array_agg(DISTINCT sourceipaddress) AS addresses
FROM tried
GROUP BY 1, 2, 3
HAVING count(DISTINCT role_name) >= 5
```

---

### One machine's role, two public addresses

The role of a machine belongs on that machine. Two public addresses can mean that a copy is in use.

- **Severity:** High. **MITRE ATT&CK:** T1552.
- **A real hit:** One machine's session from two or more public addresses.
- **Often harmless:** A machine that got a new public address, that leaves through several NAT gateways, or that uses both IPv4 and IPv6. Those are your own addresses.
- **Next:** [Attack 2](#/as2), and [A2](#/a2) to end the sessions.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="One machine's role, two public addresses" risk=readonly
AWSCloudTrail
| where UserIdentityType == "AssumedRole" and isempty(UserIdentityInvokedBy)
| where UserIdentityArn matches regex @"/i-[0-9a-f]{8,17}$"
| where SourceIpAddress matches regex @"^[0-9a-fA-F.:]+$" and not(SourceIpAddress matches regex @"^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)")
| summarize TimeGenerated = max(TimeGenerated), Calls = count(), PublicAddresses = dcount(SourceIpAddress), Addresses = make_set(SourceIpAddress, 25), Events = make_set(EventName, 50), Agents = make_set(UserAgent, 5), SourceIpAddress = take_any(SourceIpAddress) by RecipientAccountId, UserIdentityArn
| where PublicAddresses >= 2
```

#### [Athena](#tab/athena)

```sql title="One machine's role, two public addresses" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, max(eventtime) AS last_seen, count(*) AS calls,
       count(DISTINCT sourceipaddress) AS public_addresses, array_agg(DISTINCT sourceipaddress) AS addresses
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND useridentity.type = 'AssumedRole' AND useridentity.invokedby IS NULL
  AND regexp_like(useridentity.arn, '/i-[0-9a-f]{8,17}$')
  AND regexp_like(sourceipaddress, '^[0-9a-fA-F.:]+$')
  AND NOT regexp_like(sourceipaddress, '^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)')
GROUP BY 1, 2
HAVING count(DISTINCT sourceipaddress) >= 2
```

---

### Many secrets read by one identity

AWS lists many reads of secrets in a short time as something to look for.[^aws-artex]

- **Severity:** High. **MITRE ATT&CK:** T1555.
- **A real hit:** Ten or more different secrets or parameters, or one read of the whole Parameter Store from `/` down. A read of any other path counts as one name, so look at the paths in `Names`.
- **Often harmless:** Rotation, backup and deployment jobs. They read the same list every time.
- **Next:** What it read is your list for new secrets. [Attack 6](#/as6).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Many secrets read by one identity" risk=readonly
AWSCloudTrail
| where (EventSource == "secretsmanager.amazonaws.com" and EventName in ("GetSecretValue", "BatchGetSecretValue"))
    or (EventSource == "ssm.amazonaws.com" and EventName in ("GetParameter", "GetParameters", "GetParametersByPath"))
| where isempty(ErrorCode) and isempty(UserIdentityInvokedBy)
// the full ARN of a secret becomes its name, so that no secret counts twice
| extend P = parse_json(replace_regex(RequestParameters, @"arn:[^:""]*:secretsmanager:[^:""]*:\d*:secret:([^""]+)-[A-Za-z0-9]{6}""", @"\1"""))
| extend Items = case(array_length(P.names) > 0, P.names, array_length(P.secretIdList) > 0, P.secretIdList, pack_array(coalesce(tostring(P.secretId), tostring(P.name), tostring(P.path))))
| where isnotempty(tostring(Items[0]))
| summarize TimeGenerated = max(TimeGenerated), Reads = count(), Secrets = array_length(make_set(Items, 10000)), WholeStore = countif(EventName == "GetParametersByPath" and tostring(P.path) == "/" and tostring(P.recursive) =~ "true"), Names = make_set(Items, 200), Agents = make_set(UserAgent, 5), SourceIpAddress = take_any(SourceIpAddress), Addresses = make_set(SourceIpAddress, 10) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId
| where Secrets >= 10 or WholeStore > 0
```

#### [Athena](#tab/athena)

```sql title="Many secrets read by one identity" risk=readonly
-- the full ARN of a secret becomes its name, so that no secret counts twice
WITH calls AS (
  SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, eventtime, sourceipaddress, eventname,
         regexp_replace(requestparameters, 'arn:[^:"]*:secretsmanager:[^:"]*:\d*:secret:([^"]+)-[A-Za-z0-9]{6}"', '$1"') AS p
  FROM cloudtrail_logs_pp
  WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
    AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
    AND ((eventsource = 'secretsmanager.amazonaws.com' AND eventname IN ('GetSecretValue', 'BatchGetSecretValue'))
      OR (eventsource = 'ssm.amazonaws.com' AND eventname IN ('GetParameter', 'GetParameters', 'GetParametersByPath')))
    AND errorcode IS NULL AND useridentity.invokedby IS NULL),
reads AS (
  SELECT *, coalesce(CAST(json_extract(p, '$.names') AS array(varchar)), CAST(json_extract(p, '$.secretIdList') AS array(varchar)),
                     ARRAY[coalesce(json_extract_scalar(p, '$.secretId'), json_extract_scalar(p, '$.name'), json_extract_scalar(p, '$.path'))]) AS items
  FROM calls)
SELECT recipientaccountid, who, key_id, max(eventtime) AS last_seen, count(*) AS reads, cardinality(array_distinct(flatten(array_agg(items)))) AS secrets,
       count_if(eventname = 'GetParametersByPath' AND json_extract_scalar(p, '$.path') = '/' AND json_extract_scalar(p, '$.recursive') = 'true') AS whole_store,
       array_distinct(flatten(array_agg(items))) AS names, array_agg(DISTINCT sourceipaddress) AS addresses
FROM reads
WHERE element_at(items, 1) IS NOT NULL
GROUP BY 1, 2, 3
HAVING cardinality(array_distinct(flatten(array_agg(items)))) >= 10
  OR count_if(eventname = 'GetParametersByPath' AND json_extract_scalar(p, '$.path') = '/' AND json_extract_scalar(p, '$.recursive') = 'true') > 0
```

---

### Logs searched for passwords and keys

Datadog saw log searches with one stolen key, always with a limit of 1,000. The most common were for names of crypto firms and hedge funds. Others were for passwords, keys and file links.[^dd-artex]

- **Severity:** High. **MITRE ATT&CK:** T1552.
- **A real hit:** A search pattern with password, secret, token or the start of a key. A search for company names raises no alert here. Look at one `FilterLogEvents` event of your own first. If it doesn't show the search words, this rule can't fire, so run the hunt by hand instead.
- **Often harmless:** Developers who debug a sign-in. They search one log group, from the console.
- **Next:** [Someone searches your logs](#/as1/hunt-aws-log-search) shows the patterns, if your events have them. It also lists anyone with 50 or more searches, with or without the words. What the logs held needs changing.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Logs searched for passwords and keys" risk=readonly
AWSCloudTrail
| where EventSource == "logs.amazonaws.com" and EventName in ("FilterLogEvents", "StartQuery")
| extend P = parse_json(RequestParameters)
| extend Pattern = coalesce(tostring(P.filterPattern), tostring(P.queryString))
| where Pattern matches regex @"(?i)(passw|secret|token|AKIA|ASIA|private.?key|mongo|jdbc)"
| extend Groups = case(array_length(P.logGroupNames) > 0, P.logGroupNames, array_length(P.logGroupIdentifiers) > 0, P.logGroupIdentifiers, pack_array(coalesce(tostring(P.logGroupName), tostring(P.logGroupIdentifier))))
| summarize TimeGenerated = max(TimeGenerated), Searches = count(), LogGroups = array_length(make_set(Groups, 10000)), Patterns = make_set(Pattern, 25), Agents = make_set(UserAgent, 5) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="Logs searched for passwords and keys" risk=readonly
WITH searches AS (
  SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress, eventtime,
         coalesce(CAST(json_extract(requestparameters, '$.logGroupNames') AS array(varchar)), CAST(json_extract(requestparameters, '$.logGroupIdentifiers') AS array(varchar)),
                  ARRAY[coalesce(json_extract_scalar(requestparameters, '$.logGroupName'), json_extract_scalar(requestparameters, '$.logGroupIdentifier'))]) AS groups,
         coalesce(json_extract_scalar(requestparameters, '$.filterPattern'), json_extract_scalar(requestparameters, '$.queryString')) AS pattern
  FROM cloudtrail_logs_pp
  WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
    AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
    AND eventsource = 'logs.amazonaws.com' AND eventname IN ('FilterLogEvents', 'StartQuery'))
SELECT recipientaccountid, who, key_id, sourceipaddress, max(eventtime) AS last_seen, count(*) AS searches,
       cardinality(array_distinct(flatten(array_agg(groups)))) AS log_groups, array_agg(DISTINCT pattern) AS patterns
FROM searches
WHERE regexp_like(pattern, '(?i)(passw|secret|token|AKIA|ASIA|private.?key|mongo|jdbc)')
GROUP BY 1, 2, 3, 4
```

---

### A new way in, made with a key or a machine's role

New users, keys and trust outlive the key that made them. AWS saw users and roles made by the tool.[^aws-artex]

- **Severity:** High. **MITRE ATT&CK:** T1098, T1136.
- **A real hit:** Any hit. People should make these changes through single sign-on, not with a key.
- **Often harmless:** A pipeline that manages IAM with a user's key. Exclude it by user, and move it to a role.
- **Next:** [Attack 11](#/as11), and [A3](#/a3) if there is more than one.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="A new way in, made with a key or a machine's role" risk=readonly
AWSCloudTrail
| where EventSource == "iam.amazonaws.com" and isempty(ErrorCode)
| where EventName in ("CreateUser", "CreateAccessKey", "CreateLoginProfile", "UpdateLoginProfile", "AttachUserPolicy", "PutUserPolicy", "AttachRolePolicy", "PutRolePolicy", "AttachGroupPolicy", "PutGroupPolicy", "AddUserToGroup", "CreateRole", "UpdateAssumeRolePolicy", "CreatePolicyVersion", "SetDefaultPolicyVersion", "CreateServiceSpecificCredential", "DeactivateMFADevice", "CreateOpenIDConnectProvider", "CreateSAMLProvider", "UpdateSAMLProvider")
| where UserIdentityType in ("IAMUser", "FederatedUser") or UserIdentityArn matches regex @"/i-[0-9a-f]{8,17}$"
| summarize TimeGenerated = max(TimeGenerated), Changes = count(), Events = make_set(EventName, 25), Details = make_set(RequestParameters, 10), Agents = make_set(UserAgent, 5) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="A new way in, made with a key or a machine's role" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress, max(eventtime) AS last_seen,
       count(*) AS changes, array_agg(DISTINCT eventname) AS events, array_agg(DISTINCT requestparameters) AS details
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND eventsource = 'iam.amazonaws.com' AND errorcode IS NULL
  AND eventname IN ('CreateUser', 'CreateAccessKey', 'CreateLoginProfile', 'UpdateLoginProfile', 'AttachUserPolicy', 'PutUserPolicy', 'AttachRolePolicy', 'PutRolePolicy', 'AttachGroupPolicy', 'PutGroupPolicy', 'AddUserToGroup', 'CreateRole', 'UpdateAssumeRolePolicy', 'CreatePolicyVersion', 'SetDefaultPolicyVersion', 'CreateServiceSpecificCredential', 'DeactivateMFADevice', 'CreateOpenIDConnectProvider', 'CreateSAMLProvider', 'UpdateSAMLProvider')
  AND (useridentity.type IN ('IAMUser', 'FederatedUser') OR regexp_like(useridentity.arn, '/i-[0-9a-f]{8,17}$'))
GROUP BY 1, 2, 3, 4
```

---

### An access key turned into another sign-in

The new session goes on when you switch off the key.

- **Severity:** Medium. **MITRE ATT&CK:** T1550.
- **A real hit:** A federation token, a console sign-in token or a session token, made with a user's key.
- **Often harmless:** People who use their key with a second factor on the command line ask for session tokens every day. Exclude those users.
- **Next:** Deny the user, not only the key. [A1](#/a1) does it in that order.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="An access key turned into another sign-in" risk=readonly
AWSCloudTrail
| where (EventSource == "sts.amazonaws.com" and EventName in ("GetFederationToken", "GetSessionToken")) or (EventSource == "signin.amazonaws.com" and EventName == "GetSigninToken")
| where isempty(ErrorCode)
| where UserIdentityType in ("IAMUser", "FederatedUser") or UserIdentityArn matches regex @"/i-[0-9a-f]{8,17}$"
| summarize TimeGenerated = max(TimeGenerated), Tokens = count(), Events = make_set(EventName), Agents = make_set(UserAgent, 5) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="An access key turned into another sign-in" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress, max(eventtime) AS last_seen,
       count(*) AS tokens, array_agg(DISTINCT eventname) AS events
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND ((eventsource = 'sts.amazonaws.com' AND eventname IN ('GetFederationToken', 'GetSessionToken')) OR (eventsource = 'signin.amazonaws.com' AND eventname = 'GetSigninToken'))
  AND errorcode IS NULL
  AND (useridentity.type IN ('IAMUser', 'FederatedUser') OR regexp_like(useridentity.arn, '/i-[0-9a-f]{8,17}$'))
GROUP BY 1, 2, 3, 4
```

---

### Commands to machines, sent with a key or a machine's role

Systems Manager runs commands with root rights on Linux, so limit who may send them.[^aws-ssm-root] Elastic saw CyberStrikeAI send a command 29 seconds after it read an encrypted parameter.[^aws-elastic]

- **Severity:** High. **MITRE ATT&CK:** T1651, T1021.
- **A real hit:** Any command, session or pushed SSH key by a user's key or a machine's role.
- **Often harmless:** Deployment tools with a user's key. Exclude them by user.
- **Next:** [Attack 12](#/as12). Each machine in `Details` counts as entered if the command was accepted (see `Worked`). If `Details` shows `targets` with a tag and no machine numbers, every machine with that tag counts. `aws ssm list-command-invocations` lists them.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Commands to machines, sent with a key or a machine's role" risk=readonly
AWSCloudTrail
| where (EventSource == "ssm.amazonaws.com" and EventName in ("SendCommand", "StartSession", "ResumeSession", "StartAutomationExecution"))
    or (EventSource == "ec2-instance-connect.amazonaws.com" and EventName in ("SendSSHPublicKey", "SendSerialConsoleSSHPublicKey"))
| where UserIdentityType in ("IAMUser", "FederatedUser") or UserIdentityArn matches regex @"/i-[0-9a-f]{8,17}$"
| summarize TimeGenerated = max(TimeGenerated), Tries = count(), Worked = countif(isempty(ErrorCode)), Events = make_set(EventName), Details = make_set(RequestParameters, 25), Agents = make_set(UserAgent, 5) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="Commands to machines, sent with a key or a machine's role" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress, max(eventtime) AS last_seen,
       count(*) AS tries, count_if(errorcode IS NULL) AS worked, array_agg(DISTINCT eventname) AS events, array_agg(DISTINCT requestparameters) AS details
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND ((eventsource = 'ssm.amazonaws.com' AND eventname IN ('SendCommand', 'StartSession', 'ResumeSession', 'StartAutomationExecution'))
    OR (eventsource = 'ec2-instance-connect.amazonaws.com' AND eventname IN ('SendSSHPublicKey', 'SendSerialConsoleSSHPublicKey')))
  AND (useridentity.type IN ('IAMUser', 'FederatedUser') OR regexp_like(useridentity.arn, '/i-[0-9a-f]{8,17}$'))
GROUP BY 1, 2, 3, 4
```

---

### A copy of a disk or database shared outside

One call lets another account copy all the data, and nothing passes through your network.

- **Severity:** High. **MITRE ATT&CK:** T1537.
- **A real hit:** Any account number that isn't yours, or `all`, which means everyone.
- **Often harmless:** Backup services and your own accounts. Exclude those account numbers.
- **Next:** Take the sharing back at once, because the copy may not be made yet. [Attack 4](#/as4), and [A5](#/a5) to close it.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="A copy of a disk or database shared outside" risk=readonly
AWSCloudTrail
| where EventName in ("ModifySnapshotAttribute", "ModifyImageAttribute", "ModifyDBSnapshotAttribute", "ModifyDBClusterSnapshotAttribute") and isempty(ErrorCode)
| extend P = parse_json(RequestParameters)
| extend Added = coalesce(tostring(P.createVolumePermission.add), tostring(P.launchPermission.add), tostring(P.valuesToAdd))
| extend SharedWith = set_union(extract_all(@"(\d{12})", Added), extract_all(@"""(all)""", Added))
| where array_length(SharedWith) > 0
| summarize TimeGenerated = max(TimeGenerated), Copies = count(), SharedWith = make_set(SharedWith, 25), Details = make_set(RequestParameters, 25) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="A copy of a disk or database shared outside" risk=readonly
WITH shared AS (
  SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress, eventtime, requestparameters,
         coalesce(json_format(json_extract(requestparameters, '$.createVolumePermission.add')), json_format(json_extract(requestparameters, '$.launchPermission.add')),
                  json_format(json_extract(requestparameters, '$.valuesToAdd'))) AS added
  FROM cloudtrail_logs_pp
  WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
    AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
    AND eventname IN ('ModifySnapshotAttribute', 'ModifyImageAttribute', 'ModifyDBSnapshotAttribute', 'ModifyDBClusterSnapshotAttribute') AND errorcode IS NULL)
SELECT recipientaccountid, who, key_id, sourceipaddress, max(eventtime) AS last_seen, count(*) AS copies, array_agg(DISTINCT added) AS shared_with, array_agg(DISTINCT requestparameters) AS details
FROM shared
WHERE regexp_like(added, '\d{12}|"all"')
GROUP BY 1, 2, 3, 4
```

---

### Logs or detection switched off

AWS lists a stopped trail and deleted flow or DNS logs as typical of agentic attack frameworks.[^aws-artex]

- **Severity:** High. **MITRE ATT&CK:** T1685 (T1562 in the import file: Microsoft's own check for Sentinel rules doesn't know the new number yet).
- **A real hit:** Any hit, and also the refused ones. A refused try is still a try.
- **Often harmless:** Accounts being closed, and planned changes to a trail or to GuardDuty. A tool that sends the whole GuardDuty setup each time also matches if one feature is off in it. `Details` shows what was changed.
- **Next:** Switch it on again, then look at the same key in [One key, many services](#/as1/hunt-aws-burst).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="Logs or detection switched off" risk=readonly
AWSCloudTrail
| where (EventSource == "cloudtrail.amazonaws.com" and EventName in ("StopLogging", "DeleteTrail", "UpdateTrail", "PutEventSelectors", "DeleteEventDataStore", "UpdateEventDataStore", "StopEventDataStoreIngestion"))
    or (EventSource == "guardduty.amazonaws.com" and EventName in ("DeleteDetector", "DisassociateFromMasterAccount", "DisassociateFromAdministratorAccount", "DisassociateMembers", "DeleteMembers", "StopMonitoringMembers", "DeletePublishingDestination"))
    or (EventSource == "guardduty.amazonaws.com" and EventName in ("UpdateDetector", "UpdateMemberDetectors", "UpdateOrganizationConfiguration") and RequestParameters matches regex @"""(enable|autoEnable)"":\s*""?false|""status"":\s*""DISABLED""|""autoEnable(OrganizationMembers)?"":\s*""NONE""")
    or (EventSource == "config.amazonaws.com" and EventName in ("StopConfigurationRecorder", "DeleteConfigurationRecorder", "DeleteDeliveryChannel"))
    or EventName in ("DeleteFlowLogs", "DisableSecurityHub", "DeleteResolverQueryLogConfig", "DisassociateResolverQueryLogConfig", "DeleteModelInvocationLoggingConfiguration", "LeaveOrganization")
| summarize TimeGenerated = max(TimeGenerated), Tries = count(), Worked = countif(isempty(ErrorCode)), Events = make_set(EventName), Details = make_set(RequestParameters, 10) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="Logs or detection switched off" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress, max(eventtime) AS last_seen,
       count(*) AS tries, count_if(errorcode IS NULL) AS worked, array_agg(DISTINCT eventname) AS events, array_agg(DISTINCT requestparameters) AS details
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND ((eventsource = 'cloudtrail.amazonaws.com' AND eventname IN ('StopLogging', 'DeleteTrail', 'UpdateTrail', 'PutEventSelectors', 'DeleteEventDataStore', 'UpdateEventDataStore', 'StopEventDataStoreIngestion'))
    OR (eventsource = 'guardduty.amazonaws.com' AND eventname IN ('DeleteDetector', 'DisassociateFromMasterAccount', 'DisassociateFromAdministratorAccount', 'DisassociateMembers', 'DeleteMembers', 'StopMonitoringMembers', 'DeletePublishingDestination'))
    OR (eventsource = 'guardduty.amazonaws.com' AND eventname IN ('UpdateDetector', 'UpdateMemberDetectors', 'UpdateOrganizationConfiguration')
      AND regexp_like(requestparameters, '"(enable|autoEnable)":\s*"?false|"status":\s*"DISABLED"|"autoEnable(OrganizationMembers)?":\s*"NONE"'))
    OR (eventsource = 'config.amazonaws.com' AND eventname IN ('StopConfigurationRecorder', 'DeleteConfigurationRecorder', 'DeleteDeliveryChannel'))
    OR eventname IN ('DeleteFlowLogs', 'DisableSecurityHub', 'DeleteResolverQueryLogConfig', 'DisassociateResolverQueryLogConfig', 'DeleteModelInvocationLoggingConfiguration', 'LeaveOrganization'))
GROUP BY 1, 2, 3, 4
```

---

### The root user did something

No IAM policy in the account holds the root user back. A policy of the organization can, in member accounts.[^aws-scp] Nobody needs it for daily work.

- **Severity:** High. **MITRE ATT&CK:** T1078.
- **A real hit:** Any hit.
- **Often harmless:** The few tasks that only root can do. They should be in a ticket.
- **Next:** Call the owner of the account. If nobody knows of it, go to [A8](#/a8).

#### [Sentinel and Defender](#tab/sentinel)

```kql title="The root user did something" risk=readonly
AWSCloudTrail
| where UserIdentityType == "Root" and isempty(UserIdentityInvokedBy) and EventTypeName != "AwsServiceEvent"
| summarize TimeGenerated = max(TimeGenerated), Calls = count(), Refused = countif(isnotempty(ErrorCode)), Events = make_set(EventName, 50), Agents = make_set(UserAgent, 5) by RecipientAccountId, UserIdentityArn, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="The root user did something" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, sourceipaddress, max(eventtime) AS last_seen, count(*) AS calls, array_agg(DISTINCT eventname) AS events
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND useridentity.type = 'Root' AND useridentity.invokedby IS NULL AND eventtype <> 'AwsServiceEvent'
GROUP BY 1, 2, 3
```

---

### AI models opened with a key

Stolen AI capacity runs up your bill, and can power the next attack.[^aws-ti-artex]

- **Severity:** Medium. **MITRE ATT&CK:** T1496.
- **A real hit:** Model access requested, or a Bedrock key made, by a user's key or a machine's role. Many models are open from the start,[^aws-model-access] so their use raises no alert here. The hunt in [attack 13](#/as13) finds it.
- **Often harmless:** A team that starts with Bedrock. It happens once.
- **Next:** [Attack 13](#/as13), and [A7](#/a7) to stop the bill.

#### [Sentinel and Defender](#tab/sentinel)

```kql title="AI models opened with a key" risk=readonly
AWSCloudTrail
| where (EventSource == "bedrock.amazonaws.com" and EventName in ("PutUseCaseForModelAccess", "PutFoundationModelEntitlement", "CreateFoundationModelAgreement"))
    or (EventSource == "iam.amazonaws.com" and EventName == "CreateServiceSpecificCredential" and RequestParameters has "bedrock.amazonaws.com")
| where UserIdentityType in ("IAMUser", "FederatedUser") or UserIdentityArn matches regex @"/i-[0-9a-f]{8,17}$"
| summarize TimeGenerated = max(TimeGenerated), Tries = count(), Worked = countif(isempty(ErrorCode)), Events = make_set(EventName), Details = make_set(RequestParameters, 10) by RecipientAccountId, UserIdentityArn, UserIdentityAccessKeyId, SourceIpAddress
```

#### [Athena](#tab/athena)

```sql title="AI models opened with a key" risk=readonly
SELECT recipientaccountid, useridentity.arn AS who, useridentity.accesskeyid AS key_id, sourceipaddress, max(eventtime) AS last_seen,
       count(*) AS tries, count_if(errorcode IS NULL) AS worked, array_agg(DISTINCT eventname) AS events, array_agg(DISTINCT requestparameters) AS details
FROM cloudtrail_logs_pp
WHERE "timestamp" >= date_format(current_timestamp - INTERVAL '2' HOUR, '%Y/%m/%d')
  AND from_iso8601_timestamp(eventtime) > current_timestamp - INTERVAL '2' HOUR
  AND ((eventsource = 'bedrock.amazonaws.com' AND eventname IN ('PutUseCaseForModelAccess', 'PutFoundationModelEntitlement', 'CreateFoundationModelAgreement'))
    OR (eventsource = 'iam.amazonaws.com' AND eventname = 'CreateServiceSpecificCredential' AND requestparameters LIKE '%bedrock.amazonaws.com%'))
  AND (useridentity.type IN ('IAMUser', 'FederatedUser') OR regexp_like(useridentity.arn, '/i-[0-9a-f]{8,17}$'))
GROUP BY 1, 2, 3, 4
```

---

## After an alert

1. Go to [the first 15 minutes for AWS](#/aws-first15). Keep the row, because it has the key and the role.
2. Run the hunts of [attack 1](#/as1) for the same identity over 30 days.
3. Cut, then [check that they're really out](#/aws-prove).

## What these rules miss

- **Data events.** Reads from S3 aren't in CloudTrail unless you switch data events on, so no rule here counts them. [Set up your access and tools](#/aws-prepare) has the settings.
- **Other roles.** Four rules look only at users' keys and the roles of EC2 machines: a new way in, another sign-in, commands to machines, and AI models. Any other role passes them. That is a role that the attacker took with `AssumeRole`, the role of a function, a container or a pipeline, and a stolen browser session of single sign-on. People and pipelines make the same changes every day, so these roles are left out. The filter below lets most of them in.
- **A machine with one public address.** If a machine reaches AWS only from private addresses, or was silent for two hours, its stolen role shows one public address and raises no alert. A list of your own public addresses is the better test.
- **Secrets behind one name.** A read of a whole path in Parameter Store counts as one name, unless the path is `/`. For secrets read in one batch by a filter, we could not confirm how CloudTrail marks each read, so test that in your account.
- **Deleted log groups.** They are left out, because teams delete log groups when they take down an application.
- **Slow attackers.** Each rule counts within two hours.
- **What happens on the machine.** CloudTrail sees that a command was sent, not what it did.

To watch the other roles too, put this line in those four rules, in place of the line that has `/i-[0-9a-f]`. It leaves out only the roles whose name starts with `AWSReservedSSO_`, as IAM Identity Center names the ones it makes for people.[^aws-sso-roles] Then exclude your pipelines, and any role that your people sign in with another way.

```kql title="Every role except single sign-on" risk=readonly
| where UserIdentityType in ("IAMUser", "FederatedUser") or (UserIdentityType == "AssumedRole" and UserIdentityArn !contains_cs ":assumed-role/AWSReservedSSO_")
```

For Athena:

```sql title="Every role except single sign-on" risk=readonly
AND (useridentity.type IN ('IAMUser', 'FederatedUser') OR (useridentity.type = 'AssumedRole' AND NOT regexp_like(useridentity.arn, ':assumed-role/AWSReservedSSO_')))
```

## How they were tested

The KQL ran on Microsoft's Kusto emulator and the SQL on Trino, the engine that Athena is built on. Each version had to find the planted attacker and nobody else, with near misses in the same table.

Then the KQL ran over 4,950 labelled events of a real intrusion that ThreatDefence published, hour by hour.[^det-td] Six rules found the attacker there. The only alerts on anybody else came from three commands that the responders sent. The other seven stayed silent: the sample has no such successful events, and the search words that one rule needs were blacked out.

None of them ran in a real account or workspace. The import file was compared with Microsoft's published format, and not imported.

ThreatDefence's own rules gave us some of the event names.[^det-td]
