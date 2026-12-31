---
id: aws-first15
path: /aws/first-15-minutes
title: "AWS: the first 15 minutes"
nav: The first 15 minutes
group: Stop the attacker
env: aws
slot: first15
desc: Start from the one thing you know, cut in the right order, and know when to stop looking and freeze the account.
---

Work from a clean computer, with a role that the attacker never touched. Talk to each other somewhere outside the systems they may read.

1. **Find the one thing you know in the table below.** The row says which cut comes first.
2. **Follow it.** By now, a stolen key has often become something else: a role, a new user, a machine of their own.
3. **Cut all of it within the same few minutes**, and once more after 15 minutes.
4. **Check that they're really out.** Only then change passwords and keys.

> [!IMPORTANT]
> **Is the attacker an administrator in the account, or do new keys appear faster than you cut them?** Skip this page and [freeze the account](#/a3). For everything at once, use the [full lockdown](#/a8).

> [!TIP]
> **Never done this before?** [How to run a script](#/aws-how) starts at the sign-in. Every script also has a line above it, **Where to run it**, that opens the steps.

## Start from what you know

| What you have | Run this first | Then |
| --- | --- | --- |
| A key ID that starts with `AKIA` | [A1](#/a1/cut) | [Trace it](#/a1/trace), and cut every role in the answer with [A2](#/a2) |
| A key ID that starts with `ASIA` | [Trace it](#/a1/trace). **Whose they are** in the output names the role or the user behind it | [A2](#/a2/cut) for a role. [A1](#/a1/cut) for a user, with the user's name in `NAME` |
| A role that does strange things | [A2](#/a2/cut) | [Close the way in](#/a2/entry), or they take it again |
| A machine you don't know | [A4](#/a4/isolate) | Look up who started it in CloudTrail, and cut that identity |
| A web server of yours that was hacked | [A4](#/a4/isolate), then [A2](#/a2/cut) for the role it had | [Require version 2](#/a4/imds) of the metadata service |
| A bucket that is public, or was changed | [A5](#/a5/public) | [Put the objects back](#/a5/restore), after the key is cut |
| A secret that was read | [A5](#/a5/secrets) | Change it at the system that issued it |
| Accounts nobody made in your app's sign-up | [A6](#/a6) | [A2](#/a2) for the role the pool hands out |
| A bill for AI models | [A7](#/a7) | [A1](#/a1) for the key behind it |
| Only an alert, or only a worry | [The first check](#/aws-check), one script with nothing to fill in. Then the two hunts [on the AWS switches page](#/aws/find-it-first) | The row above that fits what they find |

Do you have only the name of the user? This lists its keys:

```bash risk=readonly title="The keys of one user"
aws iam list-access-keys --user-name NAME
```

## The order that works

| Move | What you do | Why it sits here |
| --- | --- | --- |
| 1. Copy the settings | [Save the state](#/aws-prepare/save-the-state-before-you-change-it), while someone else starts move 2 | It shows later what they changed. Don't wait for it |
| 2. Cut the first identity | [A1](#/a1/cut) or [A2](#/a2/cut) | It's the one thing you're sure of |
| 3. Follow it | [The trace](#/a1/trace), then A1 or A2 for each identity in it | The next identity is usually a role session that move 2 left alive |
| 4. Close what is public | [A5](#/a5/public) | Needs no credential, so no cut before this one touches it |
| 5. Isolate machines | [A4](#/a4/isolate), theirs first | A shell doesn't care about IAM |
| 6. Cut again | Moves 2 and 3, after 15 minutes | In one set of tests, single requests still got through about 11 minutes after the cut. AWS promises no limit[^aws-410] |
| 7. Check, then change secrets | [Check that they're really out](#/aws-prove) | New values are safe only when nobody can read them |

Moves 2 to 5 belong in the same few minutes. ARTEX takes the next identity as soon as one is refused.

## When to stop looking and freeze

Use [A3](#/a3) for the whole account when one of these is true:

- The trace shows that they had a role with administrator rights.
- A user, a key or a role appears that nobody on your side made, after your cut.
- You can't read CloudTrail, or it was switched off.
- Data is leaving and you can't name the identity.
- You've cut twice and they came back twice.

The freeze stops your applications as well. Ask the business owner early, because the answer takes longer than the script.

## Things that look like containment but aren't

| Action | What it leaves working | Do this instead |
| --- | --- | --- |
| Switch off the access key | The user's other keys, its console password, and every role session it took | [A1](#/a1), then [A2](#/a2) for the roles |
| Delete the user | Role sessions. You also lose the evidence of what the user could do | [A1](#/a1), and delete at the end |
| Take a role off a machine | The credentials it handed out already, which work from anywhere | [A2](#/a2) for that role |
| Change the trust policy of a role | Sessions that are open | [A2](#/a2), then the trust policy |
| Disable a person in IAM Identity Center | Sessions in AWS accounts, for up to 12 hours[^aws-idc-sessions] | A [deny for that person](#/aws-tokens/people-from-iam-identity-center) in the organization |
| Change a machine's security group | DNS, and often the connections that are open already[^aws-track] | [A4](#/a4) with `AFTER=stop` |
| Terminate their machine | Everything they did elsewhere, and the evidence is gone | [A4](#/a4) |
| Block their address | They have others | Cut the identity |

## Call for help, and tell management

[The first 15 minutes for Microsoft's cloud](#/first15/call-for-help-early) has numbers to call and a [text for management](#/first15/tell-management-now-not-later) that work here too. For AWS itself, open a support case with the highest severity your plan has, and say that the account is compromised.
