---
id: aws-works
path: /aws
title: "AWS: how containment works"
nav: How containment works
group: Stop the attacker
env: aws
slot: works
desc: What a stolen AWS credential is, why switching off a key isn't enough, and which cut reaches which credential.
---

In nearly half of the cases AWS has seen, ARTEX begins with one leaked access key.[^aws-artex] The first reflex is to switch that key off. By then it has often become something else: a role session, a new user, a machine of its own. This page explains what goes on living after each cut, so that you cut the right thing first. Codes such as [A1](#/a1) are the [kill switches for AWS](#/aws).

```scene
id: aws-works
nodes:
  actor: {x: 96, y: 190, icon: actor, t: Attacker, s: Any network}
  user: {x: 352, y: 70, icon: key, t: IAM user, s: "Access key, AKIA..."}
  role: {x: 608, y: 70, icon: tag, t: IAM role, s: "Hands out sessions"}
  org: {x: 864, y: 70, icon: shield, t: Organization, s: "Policies above the account"}
  vm: {x: 352, y: 310, icon: vm, t: Machine they started, s: In your network}
  data: {x: 864, y: 310, icon: db, t: "Buckets, secrets, databases", s: Your data}
steps:
  - {path: [actor, user], t: Sign in with a leaked key, d: "An access key is a password that works from anywhere, until someone switches it off.", log: {s: AWSCloudTrail, v: "GetCallerIdentity | AKIA... | 198.51.100.24"}, gain: [akia]}
  - {path: [actor, user, role], t: Trade it for a role, d: "The key asks for a role and gets a second set of credentials. That set belongs to the role and no longer to the user.", log: {s: AWSCloudTrail, v: "AssumeRole | Admin | returns ASIA..."}, gain: [asia]}
  - {path: [actor, role, data], t: Use the role, d: "It lists buckets and secrets, and reads the ones the role may read.", log: {s: AWSCloudTrail, v: "ListSecrets, GetSecretValue | 198.51.100.24"}, gain: [sec]}
  - {path: [actor, user, vm], t: Start a machine, d: "A small machine with a public address gives it a shell inside your network, which needs no AWS credential to keep running.", log: {s: AWSCloudTrail, v: "CreateKeyPair, RunInstances | t3.micro"}, gain: [shell]}
loot:
  akia: {t: "Access key, valid until switched off"}
  asia: {t: "Role session, 15 min to 12 h"}
  sec: {t: "Secrets, valid until changed"}
  shell: {t: Shell on a machine}
cuts:
  - {at: [actor, user], pos: 0.5, t: Switch off the user, d: "The key is refused, and so is every other way to sign in as that user. The role session goes on.", time: Allow 11 min, kill: [akia]}
  - {at: [actor, role], pos: 0.55, t: Refuse the role's old sessions, d: "A rule on the role refuses every session that was issued before this moment.", time: Allow 11 min, kill: [asia]}
  - {at: [role, org], t: Freeze the account from above, d: "A policy in the organization refuses everything in the account. An administrator inside it can't take it away.", time: Allow 11 min, kill: [akia, asia]}
  - {at: [actor, vm], pos: 0.6, t: Isolate the machine, d: "None of the cuts above reaches a shell. This one closes its network.", time: 3 minutes each, kill: [shell]}
  - {at: [role, data], t: Change the secrets, d: "Once nothing can read the new values any more.", time: Hours, kill: [sec]}
```

## AWS checks every request again

AWS looks up what an identity may do on every request it makes, and not only when it signs in.[^aws-temp-off] That works in your favor. You can't recall a credential that was handed out, but you can write a rule that refuses it, and the rule works on copies the attacker already has.

So most cuts in AWS are a **deny**. A deny wins over every allow, and it reaches further the higher you put it:

| Where the deny sits | Who it refuses | Who can take it away again |
| --- | --- | --- |
| On a user | The user, its keys, and the sessions made with [GetSessionToken](#/aws-tokens) | Any administrator in the account |
| On a role, for old sessions | Every session issued before the cut | Any administrator in the account |
| On the account, from the organization | Every user and role in the account, the root user too. Not the roles that only an AWS service can use[^aws-scp] | Only someone in the management account, or in an account that it let manage these policies[^aws-org-delegate] |
| On a bucket or a secret | Everyone you don't name, including people from outside | Whoever may change that policy |

If the attacker is an administrator, start at the third row. They undo the others in seconds.

## What a key turns into

This is the part that is easy to miss. Each item on the left has to be cut by itself.

| What they made with the key | Does it stop when the key goes off? | What cuts it |
| --- | --- | --- |
| A role session | No. It belongs to the role | [A2](#/a2) |
| A second key, or a user | No | [A1](#/a1), for each one |
| A machine with a shell on it | No | [A4](#/a4) |
| A role that trusts their own account | No | [Take it away](#/a1/made) |
| A disk copy shared with their account | No, and the copy is already theirs | Change what was on it |
| A secret they read | No | Change it at the system that issued it |

[The trace](#/a1/trace) finds the first five. It follows the key through every role it took.

## Five rules for AWS

1. **Follow the key before you count yourself done.** The key is where it began. The role sessions are where it is now.
2. **Deny first, switch off second.** With the deny in place, the user can't make a new key in the moment before the old one goes off. The scripts work in that order.
3. **Cut from above when they are an administrator.** Inside the account, their word counts as much as yours.
4. **Cut twice.** A change needs time to reach all of AWS. Someone who revoked credentials 410 times saw single requests get through for about 11 minutes in the worst case, and AWS promises no limit.[^aws-410] An attacker who watches for the cut can use the first seconds, about 4 according to one source, to make a new key or take your rule away.[^aws-window] Run every cut again after 15 minutes.
5. **Isolate their machines, and don't delete them.** They hold the best evidence you'll get.

## What a cut doesn't reach

- **Public data.** Nobody needs a credential to read a public bucket. [A5](#/a5) closes those.
- **The management account.** Policies from the organization never apply to it.[^aws-scp] Keep it empty, and guard it best.
- **Other clouds.** If the same attacker is in Azure or in your own network, those need cuts of their own. The tabs at the top lead to them.

## Where to go now

:::startbox aws
:::

New to this attacker? [All attacks, step by step](#/scenarios) shows each one from the first request to the last, and [attacks by AWS product](#/aws-products) lists every way in.

> [!IMPORTANT]
> The scripts for AWS ran against a simulated AWS, and never in a real account. [This list](#/aws/what-only-a-real-account-can-show) says what that leaves open. Try them on an account that doesn't matter first.
