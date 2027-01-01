---
id: aws
path: /kill-switches/aws
title: AWS kill switches
nav: Kill switches
also: All AWS switches
group: "AWS kill switches"
desc: Seven switches for an AWS account, built around what ARTEX was seen doing there, and one page that runs them in order.
---

These act on AWS accounts. If the same attacker is in Entra ID or Azure, those have [switches of their own](#/cloud).

:::switches aws
:::

:::board aws
:::

> [!IMPORTANT]
> These scripts were tested with Amazon's own command line against a simulated AWS, and a second program checked that the attacker's access was gone. They have not been run in a real AWS account. Every script only looks until you change `RUN`. Read what it shows, and try it on an account that doesn't matter first.

## What ARTEX does in AWS

| What was seen | Who saw it | Cut it with |
| --- | --- | --- |
| Starts from a leaked long-lived key. AWS counts that in nearly half of the cases[^aws-artex] | AWS, Google | [A1](#/a1) |
| Takes a machine's role through its metadata service, in about a third[^aws-artex] | AWS, FBI | [A2](#/a2), [A4](#/a4) |
| Tries what the key may do, partly with dry runs. One burst was 27 calls in 23 seconds[^gtig] | Google, FBI | [A1](#/a1) |
| Makes a key pair, takes a public address, and starts a small machine as a jump host[^gtig] | Google | [A4](#/a4) |
| Mounts copies of your disks on machines it started[^gtig] | Google | [A4](#/a4), [A5](#/a5) |
| Searches the logs for the names of financial firms, for passwords and for more keys[^dd-artex] | Datadog | [A1](#/a1) |
| Lists secrets, reads and changes a production one, and copies and deletes objects in S3[^arctic][^aws-arctic-blog] | Arctic Wolf, for AntiFox | [A5](#/a5) |
| Writes to a bucket of iOS apps and landing pages through leaked S3 keys[^checkpoint] | Check Point | [A5](#/a5) |
| Registers itself in a public Cognito user pool and trades that for AWS credentials[^dd-artex] | Datadog | [A6](#/a6) |
| Runs on stolen AI keys[^aws-ti-artex], and looks for models in Bedrock[^arctic] | Amazon, and Arctic Wolf for AntiFox | [A7](#/a7) |
| Abuses a pipeline's trust with the cloud, and takes its secrets and Terraform state[^wiz-artex] | Wiz, for ARTEX-Harvester | [A5](#/a5), [A2](#/a2) |

AntiFox is a fork of ARTEX.[^antifox-fork] Arctic Wolf's report covers the fork, so those rows say so.

It works in seconds, and it takes the next identity as soon as one is refused. That's why [A1](#/a1/trace) starts with finding what the first key turned into.

## What each switch stops

Select the things the attacker holds. Select a cell to see why.

```matrix for=aws
cols: [a1, a2, a3, a4, a5, a6, a7]
rows:
  - id: akia
    t: IAM user access key
    s: "Starts with AKIA"
    icon: key
    v:
      a1: [stop, "The key is off, and the user is denied everything."]
      a2: ["no", A user's key isn't a role session.]
      a3: [stop, "Refused in that account, whatever the user may do."]
      a4: ["no", The key works from anywhere.]
      a5: [part, "Secrets are refused. Buckets still open for a user who has rights to them."]
      a6: ["no", The key didn't come from Cognito.]
      a7: [part, Only the models are refused.]
  - id: asia
    t: IAM role credentials
    s: "Starts with ASIA. From a machine, a pipeline or a pod"
    icon: tag
    v:
      a1: ["no", "They belong to a role. Cutting the user who took it doesn't end them."]
      a2: [stop, "Everything handed out before the cut is refused."]
      a3: [stop, Refused in that account.]
      a4: [new, "The machine can't hand out more. What it gave already still works, so cut the role too."]
      a5: [part, Secrets are refused.]
      a6: ["no", Unless they came through Cognito.]
      a7: [part, Only the models are refused.]
  - id: adm
    t: Administrator access
    s: Can undo what you do inside it
    icon: crown
    v:
      a1: [part, "That user is cut. Others it made are not."]
      a2: [part, "That role is cut. Others it made are not."]
      a3: [stop, "The policy sits above the account, where they can't reach it."]
      a4: ["no", They don't need a machine.]
      a5: [part, They can open it again.]
      a6: ["no", They don't need to register.]
      a7: [part, Only the models are refused.]
  - id: vm
    t: Shell or jump host
    s: On a machine in your network
    icon: terminal
    v:
      a1: ["no", The shell doesn't need the key any more.]
      a2: [part, "It loses its AWS access and keeps the machine."]
      a3: [part, "It loses its AWS access and keeps the machine."]
      a4: [stop, "No new connections, but DNS still works. Stop the machine to end that and the open ones as well."]
      a5: ["no", The shell isn't in S3.]
      a6: ["no", The shell needs no sign-up.]
      a7: ["no", The shell isn't a model.]
  - id: pub
    t: Public bucket, snapshot or AMI
    s: "Data that anyone can read"
    icon: db
    v:
      a1: ["no", Nobody needs a key for it.]
      a2: ["no", Nobody needs a role for it.]
      a3: ["no", "Such a policy covers your own identities and not strangers."]
      a4: ["no", It isn't on a machine.]
      a5: [stop, Refused to the public. Copies already downloaded are gone.]
      a6: ["no", Nobody has to register for it.]
      a7: ["no", It isn't a model.]
  - id: sec
    t: Secret that was read
    s: Database password or API key
    icon: vault
    v:
      a1: ["no", Change it where it's used.]
      a2: ["no", Change it where it's used.]
      a3: ["no", Change it where it's used.]
      a4: ["no", Change it where it's used.]
      a5: [new, "Nobody can read it again. The copy still works."]
      a6: ["no", Change it where it's used.]
      a7: ["no", Change it where it's used.]
  - id: cog
    t: Self-registered Cognito user
    s: An account that the attacker signed up for
    icon: user
    v:
      a1: ["no", It isn't an IAM user.]
      a2: [stop, "Cut the role that the identity pool hands out."]
      a3: [stop, "The role it gets is refused as well."]
      a4: ["no", It doesn't need a machine.]
      a5: [part, Secrets are refused.]
      a6: [new, "No new ones. Switch off the ones that exist."]
      a7: [part, Only the models are refused.]
  - id: bed
    t: Bedrock API key
    s: Runs models on your bill
    icon: brain
    v:
      a1: [stop, "A long-term key belongs to a user, and goes off with it."]
      a2: [part, "A short-term key ends with the role it was made from."]
      a3: [stop, Refused in that account.]
      a4: ["no", The key works from anywhere.]
      a5: ["no", It isn't stored data.]
      a6: ["no", It isn't a sign-in.]
      a7: [stop, Refused for every model in that account.]
```

## Compare them

:::killtable aws
:::

## Before you pull one

- [ ] You have a role of your own in the account that the attacker never touched, and you know its ARN.
- [ ] You can sign in to the organization's management account. [A3](#/a3) needs it, and nothing inside the account can replace it.
- [ ] You know [how to run a script](#/aws-how): in AWS CloudShell, or on a computer with bash, `jq` and version 2 of the AWS command line.
- [ ] You keep the files that the scripts write. Undo reads them. CloudShell keeps your home folder, and each region has its own.
- [ ] CloudTrail is on, and its bucket is in another account.

## How long a cut takes

Allow at least 11 minutes. Someone who revoked AWS credentials 410 times found that the first refusals usually came within seconds, and that single requests still got through for about 5 minutes on connections that were kept open and about 10 on new ones, whichever way they were revoked. For DynamoDB and Lambda, a connection that was kept open wasn't refused at all for the first 4 to 5 minutes. The longest was 10 minutes and 46 seconds, and AWS promises no limit.[^aws-410] An attacker who watches for the cut can use the first seconds to give themselves a new key.[^aws-window] So run each cut a second time after 15 minutes. Wait 15 more, because the log needs that long, and then look:

{{query:aws-after}}

## What only a real account can show

A simulation follows the documentation. These points depend on your account, or the documentation doesn't settle them. Try them once in an account that doesn't matter, with `RUN=yes` and then `RUN=undo`.

| Script | What we can't be sure of | What it does about it |
| --- | --- | --- |
| [A6](#/a6) | Whether Amazon keeps authenticator apps and passkeys when it changes a user pool. The documentation doesn't say[^aws-mfa] | Compares them before and after, and puts them back. **Try this one on a copy of your pool first** |
| [A6](#/a6) | Whether Amazon accepts the change for a pool that has only authenticator apps, or one that holds a text for both kinds of verification email | Says FAILED if Amazon refuses. Then turn off self-registration in the console, as [A6](#/a6/close) says |
| [A5](#/a5), for secrets | Secrets that another service manages, such as a database password in RDS. Amazon can refuse a change[^aws-managed-secret] | Names each one as still open. Change it in that service |
| [A3](#/a3) | Whether your own role gets in afterwards, and whether there is room. An account can have 10 of these policies[^aws-scp-limits] | Says that it's not frozen when Amazon refuses. Sign in with your role right after the freeze |
| [A4](#/a4) | Network interfaces that an AWS service manages, and networks shared from another account | Names each interface that is still open |
| [A2](#/a2) | How long single requests get through | Nothing can. Run it again after 15 minutes |
| [A1](#/a1), [A2](#/a2) | Whether a sign-in that was made with `aws login` gets past the cut or the undo when it renews itself. The documentation doesn't say | Nothing. End those sign-ins by hand, as [A2](#/a2/signins) says |
| [A1](#/a1), for very busy keys | How long the trace takes. CloudTrail answers two requests a second, 50 events each | Goes on slowly, and names every region that it couldn't read |

## Find it first

{{query:aws-artex}}

{{query:aws-burst}}
