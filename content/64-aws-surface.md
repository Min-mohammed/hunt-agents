---
id: aws-surface
path: /aws/what-they-compromise
title: "Attack surface: what they go after in AWS"
nav: Attack surface
also: What they go after
group: Learn how they attack
env: aws
slot: surface
desc: Sixteen targets. What they take from each one, who has seen it happen, and where to look and what to shut.
---

Each entry says who saw it, and with which tool. Several good reports on AWS are about relatives of ARTEX and not about ARTEX itself, so the name of the tool is always there. To start from a product instead, see [Attacks by product](#/aws-products).

```targets
groups:
  - name: Identities
    items:
      - {t: Access keys of users, icon: key, take: "Long-lived keys that start with AKIA, found in code, build logs, settings files and your own log groups", who: "The start of nearly half of the cases AWS worked on.[^aws-artex] Datadog saw one used to search logs for more of them.[^dd-artex]", s: [as1], life: "Until someone switches it off"}
      - {t: Roles of machines, icon: tag, take: "Credentials that the metadata service hands to any program on the machine", who: "About a third of the cases AWS worked on.[^aws-artex] CrowdStrike saw one that could send commands to thousands of machines, without naming the cloud.[^vapor]", s: [as2, as5], life: "Hours, and the machine keeps handing out new ones"}
      - {t: Roles of pipelines and pods, icon: branch, take: "Tokens that a build job or a pod trades for a role", who: "Wiz, for ARTEX-Harvester and for CyberStrikeAI.[^wiz-artex] Exaforce, for an actor that probably uses a tool like ARTEX.[^aws-exaforce]", s: [as9, as10], life: "A role session for hours. The token behind it for up to a day"}
      - {t: Accounts it registers itself, icon: user, take: "A user in your public sign-up, and the AWS role that signed-in people get", who: "Datadog. Everything it tried with that role was refused.[^dd-artex]", s: [as8], life: "An hour for the AWS credentials, and the account until you disable it"}
      - {t: "New users, roles and trust", icon: crown, take: "Identities of its own, with names such as artex-i8831-verify and artx864-durable-admin", who: "AWS.[^aws-artex]", s: [as11], life: "Until you find and remove each one"}
  - name: Secrets and data
    items:
      - {t: Secrets Manager and Parameter Store, icon: vault, take: "Passwords and API keys. One production secret was also changed 16 times", who: "Arctic Wolf, for AntiFox.[^aws-arctic-blog] Elastic, for CyberStrikeAI.[^aws-elastic]", s: [as6], life: "Until each secret is changed where it came from"}
      - {t: Log groups, icon: file, take: "Passwords, keys, company names and file links that applications wrote to their logs", who: "Datadog. It was the most frequent action in one case.[^dd-artex]", s: [as1], life: "As long as the secrets in them"}
      - {t: S3 buckets, icon: db, take: "Objects read, copied and deleted, and files written to a bucket that held iOS apps and landing pages", who: "Check Point for the write.[^checkpoint] Arctic Wolf for the copies and deletions, by AntiFox.[^arctic]", s: [as7], life: "Not recoverable once copied"}
      - {t: Copies of disks, icon: db, take: "Snapshots of your disks, mounted on a machine that the attacker started", who: "Google. Seventeen copies on one machine.[^gtig]", s: [as4], life: "Not recoverable once copied"}
      - {t: State files of Terraform, icon: file, take: "The secrets that a deployment created, in clear text", who: "Wiz, for ARTEX-Harvester and for CyberStrikeAI.[^wiz-artex]", s: [as9], life: "As long as the secrets inside"}
  - name: Compute
    items:
      - {t: Your network, icon: server, take: "A small machine with a public address, as a way in and out", who: "Google.[^gtig] The FBI lists the key pairs and the addresses too.[^fbi]", s: [as3], life: "Until you isolate it"}
      - {t: Machines you already run, icon: terminal, take: "Commands as root or SYSTEM through Systems Manager", who: "Elastic and Wiz, for CyberStrikeAI.[^aws-elastic][^wiz-artex]", s: [as12], life: "Until the role loses the right"}
      - {t: Functions, icon: app, take: "Changed code, and the role that the function runs with", who: "AWS tells you to look for it.[^aws-artex] No public case describes one.", s: [as12], life: "Until you publish the old code again"}
      - {t: Kubernetes, icon: k8s, take: "The node, the tokens of every pod on it, and then the cluster", who: "Wiz. Seven EKS clusters in one CyberStrikeAI case.[^wiz-artex]", s: [as10], life: "Until the nodes are rebuilt"}
      - {t: AI models, icon: brain, take: "Keys for model services, and models in Bedrock on your bill", who: "Amazon for the keys.[^aws-ti-artex] Arctic Wolf for the search in Bedrock, by AntiFox.[^aws-arctic-blog]", s: [as13], life: "Until the key is off"}
  - name: The way in from outside
    items:
      - {t: Trust between accounts, icon: building, take: "A partner's access, used against you", who: "The FBI describes it for cloud trust in general, and doesn't say that it was AWS.[^fbi]", s: [as11], life: "Until you take the partner out of the trust policy"}
```

## How the pieces connect

The loop is the same as in Azure:

1. **Get one identity.** A leaked key, the role of a machine, a build job, or a sign-up form.
2. **Ask what it may do.** Hundreds of small calls, some of them dry runs. Most are refused, and that doesn't slow it down.
3. **Turn it into more credentials.** Log groups, secrets, start scripts, state files, the tokens of pods.
4. **Go back to step 2 with each of them.** Arctic Wolf saw AntiFox check six users within four seconds.[^aws-arctic-blog]
5. **Make access last.** New users, new roles, a jump host.
6. **Take data, change it, or use your models.**

Two things differ from Azure, and both help you:

- **AWS records changes and reads of settings by default.** CloudTrail names the key behind each call, so you can follow one key into the next role. The [trace script](#/a1/trace) does that. Reads and writes of the data itself, such as objects in S3, need data events, which are off by default.[^aws-data-events]
- **Role credentials can be ended.** A rule on the role refuses everything that it handed out before a moment you choose.[^aws-revoke] A managed identity's token in Azure can't be recalled like that.

One thing is worse. A user's key has no expiry date.

## What is not in the public record

- No report describes ARTEX in RDS or DynamoDB in detail. AWS lists changed RDS passwords as something to look for in attacks by agents.[^aws-artex]
- No report describes ARTEX in ECS containers.
- The one EKS case with a full story, over four days, was CyberStrikeAI.[^wiz-artex]
- Google saw ARTEX try to start machines with stronger roles. Those tries seem to have failed.[^gtig]
- Attribution changes. Read the linked report before you name an actor to a client.
