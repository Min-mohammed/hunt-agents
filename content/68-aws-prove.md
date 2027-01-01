---
id: aws-prove
path: /aws/prove-containment
title: "AWS: verify containment, and check that they're really out"
nav: Verify containment
also: "Check that they're really out"
group: Check and recover
env: aws
slot: prove
desc: Try an old credential again, look for whatever got through, and sign off against a list.
---

A script that ended without an error isn't proof. A stolen credential that is refused is. You can't use the attacker's copy, so you take one of your own before the cut and watch it die.

## 1. Try an old session again

Save a session of the role that you're about to cut. Use a test role with the same rights if you can't get one.

#### [A role that you may take](#tab/role)

```bash risk=readonly title="Before the cut: save a session of the role"
(umask 077; aws sts assume-role --role-arn arn:aws:iam::{{AWS_ACCOUNT}}:role/{{AWS_ROLE}} --role-session-name ir-canary > canary.json)
```

#### [The role of a machine](#tab/machine)

```bash risk=readonly title="On the machine, before the cut: save the session it hands out"
(umask 077; at=http://169.254.169.254/latest
token=$(curl -s -X PUT -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' $at/api/token)
curl -s -H "X-aws-ec2-metadata-token: $token" "$at/meta-data/iam/security-credentials/$(curl -s -H "X-aws-ec2-metadata-token: $token" $at/meta-data/iam/security-credentials/)" > canary.json)
```

Copy the file to the computer that you respond from, and delete it on the machine.

#### [The key of a user](#tab/user)

You don't have the secret half of a stolen key, and AWS doesn't show it again. So make a test user with one key and a small right, and cut it together with the stolen one. Save its key as `canary.json`:

```json title="canary.json, for a test user"
{ "AccessKeyId": "AKIA...", "SecretAccessKey": "..." }
```

---

A test user or a test role doesn't die by itself. Run the same script for it, with the same settings, right after the real one.

Then start this in a second window. Put a call in `TRY` that the role may make today.

```bash risk=readonly title="Try the old session every 30 seconds, and say when it dies" file=aws-replay.sh
```

It tries once before you cut, and stops if the call is refused already. A refusal afterwards would prove nothing. For the same reason it tells an expired session apart from a refused one.

> [!CAUTION]
> Don't test with `aws sts get-caller-identity`. AWS answers it even when a policy refuses everything,[^aws-whoami] so it makes a good cut look like a failed one.

Write down the time of the last answer. That is your real containment time. In one set of tests, single requests still got through about 11 minutes after a cut,[^aws-410] so *refused* counts when it has stayed that way.

## 2. Look for anything that got through

Set [the time of your cut](#params), and wait until it's at least 30 minutes ago. Single requests can pass for about 11 minutes, and the log needs up to 15 more.

{{query:aws-after}}

`Worked` counts the calls that AWS allowed, and `Refused` those that it refused because the caller wasn't allowed to make them. `FailedNotRefused` stays open until you have looked at it: the call failed for another reason, such as a name that doesn't exist, so it doesn't show that the attacker is out. The file that [the trace](#/a1/trace) writes holds the error of each call.

`LastWorked` is the time of the last call that worked. `Why` says what ties a row to the attacker: `the key`, `the role`, `the same user`, which is the owner of the key with another key or a session, or only `the same address`.

New sessions of a role that you left open for your own programs also show under `Worked`. They don't mean that the cut failed. The hunt leaves out `GetCallerIdentity`, because AWS answers it even when everything is refused. You can still see it in CloudTrail. An empty answer doesn't prove that no object in S3 was read. Those reads are only in the log if somebody had turned on [data events](#/aws-prepare/turn-on-the-logs-you-will-need).[^aws-data-events]

## 3. Trace it once more

Run [the trace](#/a1/trace) again for every stolen key. Compare it with the first one:

| The new trace shows | It means |
| --- | --- |
| Only refused calls since the cut, with an error such as `AccessDenied` | The cut holds, and they're still trying |
| Calls that failed with another error, such as a name that doesn't exist | It doesn't show that the cut holds. Look at each one |
| Nothing since the cut, for a key that is switched off | It doesn't tell you whether they stopped. AWS says that calls to S3 with credentials that aren't valid don't reach CloudTrail,[^aws-s3-logs] and a test in 2021 found none for EC2 and Kinesis either[^aws-dead-key] |
| Nothing since the cut, for a role | They stopped, or moved to an identity that you don't know |
| A role in **Roles it took** that wasn't there before | Cut it with [A2](#/a2), and start this page again |
| Something new in **What it changed** | They were faster than the cut. Take it away |

## 4. Compare the settings

Run [the copy](#/aws-prepare/save-the-state-before-you-change-it) again and lay the two folders side by side. Every difference has to be a cut of yours, or something you can explain. Some things change by themselves: when a secret was last read, machines that come and go with the load, and scheduled backups. `hashes.txt` always differs.

```bash risk=readonly title="Which files changed, and what changed in users, roles and policies?"
diff -rq aws-state-BEFORE aws-state-AFTER || true
sorted() { jq -S 'del(.. | .RoleLastUsed?) | map_values(if type == "array" then sort_by(.Arn) else . end)' "$1/iam.json"; }
diff -U 2 <(sorted aws-state-BEFORE) <(sorted aws-state-AFTER) || true
```

The second part leaves out when each role was last used, because that changes without anybody touching it. Lines that begin with `+` are new.

The copy leaves some things out. The policies of secrets, functions and encryption keys aren't in it, and a new password for a user who had one already doesn't show. Look for those under **What it changed** in the trace. The copy also doesn't say with whom a disk copy, an image or a database copy is shared. The history does, for the last 90 days[^aws-ct-history] and for one region at a time:

```bash risk=readonly title="Disk copies, images and database copies that were shared, and with whom"
for event in ModifySnapshotAttribute ModifyImageAttribute ModifyDBSnapshotAttribute ModifyDBClusterSnapshotAttribute; do
  aws cloudtrail lookup-events --region {{AWS_REGION}} --lookup-attributes AttributeKey=EventName,AttributeValue=$event --query 'Events[].CloudTrailEvent' --output json |
    jq -c '.[] | fromjson | [.eventTime, .eventName, .errorCode // "worked", .userIdentity.arn, .requestParameters]'
done
```

Look at the lines that say `worked`. If one of them *adds* `all`, or an account number that you don't know, assume that they have the data. The other lines are calls that failed, or sharing that was taken away.

## 5. Watch for somebody undoing it

For as long as the hold lasts, look every hour whether each cut is still there. Don't rely on a practice run of [A1](#/a1) or [A2](#/a2) for this: it doesn't say whether the rule is still on the user or the role. This does, with the user's name in `NAME`:

```bash risk=readonly title="Is each rule still there?"
aws iam list-access-keys --user-name NAME --query 'AccessKeyMetadata[].[AccessKeyId, Status]' --output text
aws iam get-user-policy --user-name NAME --policy-name IR-Contain --query PolicyDocument
aws iam get-role-policy --role-name {{AWS_ROLE}} --policy-name IR-Contain-Sessions --query PolicyDocument
aws iam get-role-policy --role-name {{AWS_ROLE}} --policy-name IR-Contain-All --query PolicyDocument
```

`NoSuchEntity` means that the rule isn't there. For the last line that is normal, unless you cut the role with `WHAT=all`. The practice run of [A3](#/a3) lists the policies on the account.

A key that is active again, or a rule that is gone or reads differently, means that somebody inside has rights you missed. Then [freeze the account](#/a3).

## Exit criteria

Don't say "contained" until every line is true. Print the list and have two people sign it.

- [ ] The old session was refused, and stayed refused for at least 30 minutes.
- [ ] Every cut was run a second time, at least 15 minutes after the first.
- [ ] The hunt in step 2 shows nothing that worked more than 11 minutes after the cut, apart from calls that you can explain, and you have looked at everything under `FailedNotRefused`.
- [ ] Every user, key, role and machine that the trace found is cut or explained.
- [ ] No role trusts an account you don't know.
- [ ] No disk copy, image or bucket is shared with an account you don't know.
- [ ] Every secret that they could read is on the list for changing, with an owner.
- [ ] [The hold](#/aws-tokens/work-out-your-hold) is over for each identity before you undo its cut.
- [ ] You did all of this in every region, and looked for the same names in your other accounts.
- [ ] The way in is closed. A key that leaked from a repository leaks again until it's gone from there.

After that, [recover](#/recover) in the same order as in any other cloud: administrators first, then the systems that deploy, then everything else.

Before you tell anybody, read [what to say to whom](#/prove/what-to-tell-people).
