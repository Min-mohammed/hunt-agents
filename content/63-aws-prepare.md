---
id: aws-prepare
path: /aws/prepare
title: "AWS: set up your access and tools"
nav: Set up your access and tools
group: Get ready
env: aws
slot: prepare
desc: The role you respond with, a way in from above, a copy of the settings, and the logs you'll wish you had.
---

> [!CAUTION]
> **You are responsible for what you run.** From here on the pages hold scripts that switch off keys, refuse roles and close networks. Read each one, test it outside production, and get approval. See the [disclaimer](#/disclaimer).

Fill in your [incident details](#params) first. Then every command on every page has them.

## Roles you need

| To do this | You need |
| --- | --- |
| Cut users and roles, isolate machines, close data | A role with `AdministratorAccess` in that account, which the attacker never touched |
| Freeze the account, or refuse the AI models | An administrator in the organization's management account |
| End a person's sessions | An administrator of IAM Identity Center |
| Look without changing | A role with `SecurityAudit` and `ViewOnlyAccess`. It's enough for the trace, and for most of the copy below |

Two people are better than one: one in the account, and one in the management account.

## Check your way back in

The role you work with has to survive your own cut. Find out who may take it:

```bash risk=readonly title="Who are you, and who may take your role?"
aws sts get-caller-identity
aws iam get-role --role-name NAME --query Role.AssumeRolePolicyDocument
```

- [ ] You reach the role from IAM Identity Center or from another account, and not from a user or a role inside the account that you may have to freeze.
- [ ] You know its ARN. [A3](#/a3) needs it to leave you in.
- [ ] Somebody can sign in to the management account today, with a second factor that is in the room.
- [ ] The root user of the account has a second factor, no access keys, and an email address that still works.

## Connect

**Never used AWS?** [How to run a script](#/aws-how) goes through it step by step.

Use AWS CloudShell, or a computer with bash, `jq` and version 2 of the AWS command line. CloudShell opens with the rights of whoever is signed in to the console, so check who that is before you paste anything.

CloudShell keeps files in your home folder, one for each region. The undo of a script reads the file that the cut wrote. So run both in the same region and the same folder.

CloudShell also ends a session after 20 to 30 minutes in which nobody presses a key, even when a script is still running.[^aws-shell] For the trace, the copy and [the last check](#/aws-prove), use a computer, or press a key now and then.

## Save the state before you change it

The copy is your evidence of what the attacker changed, and it helps you to put things back. It holds users, roles, policies, keys, buckets, machines, networks and functions. It also holds which users have a password or a second factor, and whether each trail is recording. It holds the names of your secrets and never their values.

```bash risk=readonly title="Copy the settings of the account to a folder" file=aws-save-state.sh
```

It says what it couldn't read. Settings of Lambda functions are left out on purpose, because people keep passwords there. Also not in the copy: who may use a secret, a function or an encryption key by its own policy, and with whom disk copies are shared. [The trace](#/a1/trace) shows changes to those by the identity you follow. Take the folder out of the account when it's done. It is a map of who may do what.

> [!IMPORTANT]
> Don't let the copy hold up an urgent cut. The FBI's advice on ARTEX is to preserve logs, and also not to wait with containment while an export runs.[^fbi]

## Turn on the logs you will need

Logs don't reach back. Whatever is off today is unknown until now.

| Log | Tells you | Is it on? |
| --- | --- | --- |
| CloudTrail event history | Changes to settings, and most reads of them. Not who read or wrote data, such as the objects in a bucket | Always, for 90 days. In one account and one region at a time[^aws-ct-history] |
| A CloudTrail trail | The same, for as long as you keep it | Only if you made one. Send it to a bucket in another account |
| Data events of CloudTrail | Who read which object in S3, and which function ran | Off[^aws-data-events] |
| VPC flow logs | Which machine talked to which address | Off, until you turn them on |
| GuardDuty | Alerts on stolen credentials and strange calls | Off, until you turn it on |

New events take about 5 minutes on average to arrive, and AWS doesn't promise a time.[^aws-ct-delay] So a quiet log right after a cut says nothing yet.

## Do these on a quiet day

These take an hour on a quiet day. During an attack they can't be done at all, or only badly.

- [ ] Every account is in an organization, and nothing runs in the management account.
- [ ] An organization trail writes to a bucket in an account of its own.
- [ ] A policy that [ends a person's sessions](#/aws-tokens/people-from-iam-identity-center) is written and has been tried on a test account.
- [ ] Machines [require version 2](#/a4/imds) of the metadata service.
- [ ] S3 is [closed to the public](#/a5/public) for the whole account, except for buckets that have to be open.
- [ ] Programs use roles. Each access key that is left has an owner, and somebody asks why it's there.
- [ ] You made a test role for [the last check](#/aws-prove), and did a cut and an undo with it.
