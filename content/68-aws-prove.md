---
id: aws-prove
path: /aws/prove-containment
title: "AWS: check that they're really out"
nav: Check that they're really out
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

Write down the time of the last answer. That is your real containment time. Single requests can still get through for up to 10 minutes,[^aws-410] so *refused* counts when it has stayed that way.

## 2. Look for anything that got through

Set [the time of your cut](#params), and wait until it's at least 15 minutes ago. The log needs that long.

{{query:aws-after}}

## 3. Trace it once more

Run [the trace](#/a1/trace) again for every stolen key. Compare it with the first one:

| The new trace shows | It means |
| --- | --- |
| Only refused calls since the cut | The cut holds, and they're still trying |
| Nothing since the cut | They stopped, or moved to an identity that you don't know |
| A role in **Roles it took** that wasn't there before | Cut it with [A2](#/a2), and start this page again |
| Something new in **What it changed** | They were faster than the cut. Take it away |

## 4. Compare the settings

Run [the copy](#/aws-prepare/save-the-state-before-you-change-it) again and lay the two folders side by side. Every difference has to be a cut of yours.

```bash risk=readonly title="Which files changed, and what changed in users, roles and policies?"
diff -rq aws-state-BEFORE aws-state-AFTER || true
sorted() { jq -S 'del(.. | .RoleLastUsed?) | map_values(if type == "array" then sort_by(.Arn) else . end)' "$1/iam.json"; }
diff -U 2 <(sorted aws-state-BEFORE) <(sorted aws-state-AFTER) || true
```

The second part leaves out when each role was last used, because that changes without anybody touching it. Lines that begin with `+` are new.

The copy doesn't say with whom a disk copy, an image or a database copy is shared. The history does, for the last 90 days[^aws-ct-history] and for one region at a time:

```bash risk=readonly title="Disk copies, images and database copies that were shared, and with whom"
for event in ModifySnapshotAttribute ModifyImageAttribute ModifyDBSnapshotAttribute ModifyDBClusterSnapshotAttribute; do
  aws cloudtrail lookup-events --region {{AWS_REGION}} --lookup-attributes AttributeKey=EventName,AttributeValue=$event --query 'Events[].CloudTrailEvent' --output json |
    jq -c '.[] | fromjson | [.eventTime, .eventName, .userIdentity.arn, .requestParameters]'
done
```

An account number or `all` that you don't know means that they have the data already.

## 5. Watch for somebody undoing it

For as long as the hold lasts, run each cut that you made as a practice run every hour. It shows the state of today. A key that is active again, or a rule named `IR-Contain` that is gone, means that somebody inside has rights you missed. Then [freeze the account](#/a3).

## Exit criteria

Don't say "contained" until every line is true. Print the list and have two people sign it.

- [ ] The old session was refused, and stayed refused for at least 30 minutes.
- [ ] Every cut was run a second time, at least 10 minutes after the first.
- [ ] The hunt in step 2 returns no row that was allowed.
- [ ] Every user, key, role and machine that the trace found is cut or explained.
- [ ] No role trusts an account you don't know.
- [ ] No disk copy, image or bucket is shared with an account you don't know.
- [ ] Every secret that they could read is on the list for changing, with an owner.
- [ ] [The hold](#/aws-tokens/work-out-your-hold) is over for each identity before you undo its cut.
- [ ] You did all of this in every region, and looked for the same names in your other accounts.
- [ ] The way in is closed. A key that leaked from a repository leaks again until it's gone from there.

After that, [recover](#/recover) in the same order as in any other cloud: administrators first, then the systems that deploy, then everything else.

Before you tell anybody, read [what to say to whom](#/prove/what-to-tell-people).
