---
id: aws-products
path: /aws/products
title: Attacks by AWS product
nav: Attacks by product
group: Learn how they attack
env: aws
slot: products
desc: Pick a product, such as S3 or IAM. See how the attacker gets in, what it leaves in the logs, and how to stop it.
---

When someone asks "how do they get into our EC2 machines?", start here. Pick the product, and you get each way in, what it leaves in the logs, and a link to the full walkthrough, the hunt and the containment.

Each way in is written to be recognized, not run. The label in front says how sure anyone can be:

| Label | What it means |
| --- | --- |
| **Reported** | A named source saw ARTEX do it, or saw it in cases it links to ARTEX |
| **Reported for a similar tool** | Seen with AntiFox, which is a fork of ARTEX, with CyberStrikeAI, or with an actor that probably uses such a tool |
| **Not reported** | The product allows it, and no public case shows it. This is our inference |

```products
groups:
  - name: Identities
    items:
      - prod: IAM users and access keys
        icon: key
        want: "A key that works from anywhere and has no expiry date. It's the most common way in."
        paths:
          - t: A leaked key is tried out
            how: "**Reported.** Someone finds a key that starts with `AKIA` in a public code repository, client-side code or a container image, and the agent asks what it may do. AWS counts exposed keys in nearly half of its cases.[^aws-artex] Google saw 27 events in 23 seconds of probing, and in the AWS work also saw dry runs.[^gtig]"
            see: "`GetCallerIdentity`, then `List` and `Describe` calls to many services, most of them refused. In EC2 the error `Client.DryRunOperation` means that the call would have worked."
            mitre: [T1078.004, T1580]
            scenario: as1
            hunts: [aws-burst, aws-artex]
          - t: The key becomes a session that outlives it
            how: "**Reported for a similar tool.** `GetSessionToken` turns a key into a session of up to 36 hours with the user's permissions, except that it can call IAM only if MFA was given, and only a few STS calls.[^aws-gst] Exaforce saw its actor do that, and says the session goes on when the key is off.[^aws-exaforce]"
            see: "`GetSessionToken` by a user who never called it, then calls with a key ID that starts with `ASIA`."
            mitre: [T1550.001, T1078.004]
            scenario: as1
            hunts: []
          - t: New users and keys for later
            how: "**Reported.** AWS found users and roles that the agents made, with names that start with `artex` or `artx`. They often make several, and some have other names.[^aws-artex]"
            see: "`CreateUser`, `CreateAccessKey` and `AttachUserPolicy` from an identity that isn't an administrator."
            mitre: [T1136.003, T1098.001]
            scenario: as11
            hunts: [aws-new-identities, aws-artex]
        contain: a1
      - prod: IAM roles
        icon: tag
        want: "Rights that nobody has to sign in for. Whoever can take a role gets its credentials."
        paths:
          - t: Every role name is tried
            how: "**Reported.** AWS lists many `AssumeRole` attempts against different role names as typical of agent frameworks during discovery. Separately, it lists ARTEX session names such as `artx-readonly`.[^aws-artex]"
            see: "`AssumeRole` with `AccessDenied` for one role after the other."
            mitre: [T1078.004, T1548.005]
            scenario: as1
            hunts: [aws-artex, aws-burst]
          - t: A stronger role is passed to something new
            how: "**Reported**, and it seems to have failed. Google saw ARTEX try to start machines with promising roles attached, to read the role's credentials there. The tries seem to have failed because the instance profile ARNs were invalid.[^gtig]"
            see: "`RunInstances` with an `iamInstanceProfile`, several times, with errors. The right to pass a role leaves no event of its own.[^aws-pass]"
            mitre: [T1098.003, T1552.005]
            scenario: as5
            hunts: [aws-pass-role]
          - t: Trust in another account
            how: "**Reported**, for cloud trust in general. The FBI describes access through a partner's trust and doesn't name AWS.[^fbi] In AWS that would be a role whose trust policy names the partner's account."
            see: "`AssumeRole` from an account number that isn't yours, at an hour or from an address that the partner never used. The linked hunt doesn't look for these calls. It shows only trust that was written or changed in the time you search."
            mitre: [T1199]
            scenario: as11
            hunts: [aws-new-identities]
        contain: a2
      - prod: Cognito
        icon: user
        want: "An account in your app, and with luck an AWS role behind it."
        paths:
          - t: It signs itself up
            how: "**Reported.** Datadog saw ARTEX register in public user pools, collect tokens, trade them for AWS credentials and try nearly every read-only call. The role was narrow, so all of them failed.[^dd-artex]"
            see: "Many `SignUp` calls from one address, some with `ARTeX` in the user agent, then a session called `CognitoIdentityCredentials` that lists buckets and secrets."
            mitre: [T1136.003, T1078.004]
            scenario: as8
            hunts: [aws-sign-up]
          - t: Account recovery is abused
            how: "**Reported.** Datadog cites Wiz for the abuse of account recovery through `ForgotPassword` and `ResendConfirmationCode`.[^dd-artex]"
            see: "The same address asks for codes for many people."
            mitre: [T1110, T1078.004]
            scenario: as8
            hunts: [aws-sign-up]
        contain: a6
  - name: Compute
    items:
      - prod: EC2
        icon: vm
        want: "The role of the machine, what is on its disks, and a place inside your network."
        paths:
          - t: A web flaw reaches the metadata service
            how: "**Reported.** A web application is tricked, or made to run code, so that it asks `169.254.169.254`, and the answer holds the credentials of the machine's role. AWS found this in about a third of its cases, with version 1 of the service as the common factor.[^aws-artex]"
            see: "The role of the machine used from an address that isn't the machine's. The hunt shows this only if the machine itself also made a logged call in the time you search."
            mitre: [T1190, T1552.005]
            scenario: as2
            hunts: [aws-machine-creds]
          - t: It starts a jump host of its own
            how: "**Reported.** Google saw ARTEX make a key pair, take a public address, fail to create a security group, and start `t3.micro` machines in groups that were there already.[^gtig]"
            see: "`CreateKeyPair`, `AllocateAddress` and `RunInstances` from one identity within minutes."
            mitre: [T1578.002, T1133]
            scenario: as3
            hunts: [aws-jump-host]
          - t: Start scripts hand over passwords
            how: "**Reported for a similar tool.** Whoever may describe a machine can read its user data. Elastic counted 56 such requests in 141 milliseconds, by CyberStrikeAI.[^aws-elastic]"
            see: "`DescribeInstanceAttribute` with `userData` for many machines at once."
            mitre: [T1552, T1580]
            scenario: as12
            hunts: [aws-user-data]
        contain: a4
      - prod: Systems Manager
        icon: terminal
        want: "A shell on every machine that it manages, without an open port."
        paths:
          - t: Commands go out through the service
            how: "**Reported for a similar tool.** Its agent runs as root on Linux and SYSTEM on Windows.[^aws-ssm-root] Elastic saw CyberStrikeAI send a command 29 seconds after it read a parameter.[^aws-elastic] Wiz saw it open sessions.[^wiz-artex] CrowdStrike saw ARTEX issue commands through a cloud systems manager, and doesn't name the cloud.[^vapor]"
            see: "`SendCommand` or `StartSession` from a role that belongs to a machine or a pod."
            mitre: [T1651]
            scenario: as12
            hunts: [aws-run-code]
        contain: a2
      - prod: Lambda
        icon: app
        want: "The role of the function, the passwords in its settings, and code that runs without a machine."
        paths:
          - t: The code of a function is changed
            how: "**Not reported** in a public case. AWS tells you to check for changed functions after an attack by agents, and lists function names such as `artex_i7774_apiprobe`.[^aws-artex]"
            see: "`UpdateFunctionCode20150331v2` from an identity that never deploys."
            mitre: [T1648, T1546]
            scenario: as12
            hunts: [aws-run-code]
          - t: Its settings are read
            how: "**Not reported.** The settings of a function hold environment variables. Anyone who may read the configuration usually reads them too, unless they are encrypted with a key of your own that the reader can't use.[^aws-lambda-env-kms] Code inside the function also finds the role's credentials there.[^aws-lambda-env]"
            see: "`GetFunctionConfiguration20150331v2` or `ListFunctions20150331` in a burst. Listing functions shows their variables as well."
            mitre: [T1552]
            scenario: as6
            hunts: []
        contain: a2
      - prod: EKS
        icon: k8s
        want: "One node, then the token of every pod on it, then the cluster and the AWS roles behind the pods."
        paths:
          - t: A powerful pod opens the node
            how: "**Reported.** For ARTEX-Harvester, Wiz describes a stolen service account token, a pod with the node's disk mounted, and then the tokens of the other pods on that node. It doesn't say that this was EKS. In seven EKS clusters the tool was CyberStrikeAI.[^wiz-artex]"
            see: "A pod with `hostPath` or `privileged` in the audit log, made by the account of an application. The log is off by default.[^aws-eks-logs]"
            mitre: [T1610, T1611]
            scenario: as10
            hunts: [aws-cluster]
          - t: A pod's token is used from outside
            how: "**Reported for a similar tool.** Exaforce describes an open endpoint that gave up the token of a pod. It also says that its actor sends stolen tokens to AWS from its own servers.[^aws-exaforce]"
            see: "`AssumeRoleWithWebIdentity` for a pod's role, from an address outside your network."
            mitre: [T1528, T1550.001]
            scenario: as10
            hunts: [aws-web-tokens]
        contain: as10
      - prod: ECS and Fargate
        icon: box
        want: "The role of the task, and the secrets that were passed to the container."
        paths:
          - t: The container's own credentials address
            how: "**Not reported.** A task gets its role from `169.254.170.2` and not from the machine's metadata service.[^aws-container-creds] A flaw that can read the container's environment and make requests can get the role there. Version 2 of the metadata service doesn't cover it."
            see: "The task's role used from an address outside your network. Its session is named after the task, so the hunt for machines misses it. Compare the addresses of that role by hand."
            mitre: [T1190, T1552.005]
            scenario: as2
            hunts: []
        contain: a2
  - name: Secrets and data
    items:
      - prod: Secrets Manager and Parameter Store
        icon: vault
        want: "Every password that the identity may read. That's often more than anyone meant to allow."
        paths:
          - t: Listed, read, and changed
            how: "**Reported for a similar tool.** Arctic Wolf saw AntiFox list secrets, read one that production used, and change it 16 times.[^aws-arctic-blog] Elastic saw CyberStrikeAI decrypt a parameter.[^aws-elastic]"
            see: "`ListSecrets`, a row of refusals, and then `GetSecretValue` that works. CloudTrail records each read and each change.[^aws-sm-logs]"
            mitre: [T1555.006, T1565.001]
            scenario: as6
            hunts: [aws-secrets]
        contain: a5
      - prod: CloudWatch Logs
        icon: file
        want: "Whatever your applications print: keys, passwords, customer names, links to files."
        paths:
          - t: The logs are searched for keys
            how: "**Reported.** With a stolen key, the most frequent call was `FilterLogEvents`, always with a limit of 1,000. The search words included `password`, `AKIA`, `mongo`, `s3://` and the names of funds.[^dd-artex]"
            see: "Many `FilterLogEvents` calls from one identity, with those words in `filterPattern` where your events show it."
            mitre: [T1552, T1654]
            scenario: as1
            hunts: [aws-log-search]
        contain: a1
      - prod: S3
        icon: db
        want: "Exports, backups and state files, and web pages that your customers trust."
        paths:
          - t: Buckets are probed without a key
            how: "**Reported.** Every session that Datadog looked at began with requests to S3 without any key. The agent asked for a file that can't exist first, to learn what a miss looks like.[^dd-artex]"
            see: "`GetObject` by `anonymous` for a name such as `zzz_nonexistent_abc.txt`. You only see it if data events are on. They are off by default.[^aws-data-events]"
            mitre: [T1619, T1530]
            scenario: as7
            hunts: [aws-objects]
          - t: A bucket with apps and landing pages is changed
            how: "**Reported.** An open web API gave away S3 keys, and the agent wrote to a bucket that held iOS apps and landing pages. Its owners put the manifest file back later.[^checkpoint]"
            see: "`PutObject` on a web page, an app or its manifest by an identity that never deploys. You only see it if data events are on.[^aws-data-events] Don't count on the hunt to show an app file that was overwritten: look for `PutObject` on `.ipa` and `.apk` files in CloudTrail yourself."
            mitre: [T1565.001]
            scenario: as7
            hunts: [aws-objects]
          - t: Objects are copied and deleted
            how: "**Reported for a similar tool.** Arctic Wolf saw AntiFox list, read, copy and delete objects with valid keys.[^arctic]"
            see: "`ListObjectVersions`, then `CopyObject` and `DeleteObject` in a row. You only see them if data events are on.[^aws-data-events]"
            mitre: [T1530, T1485]
            scenario: as7
            hunts: [aws-objects]
        contain: a5
      - prod: EBS disks and snapshots
        icon: db
        want: "The whole disk of a server, without touching the server."
        paths:
          - t: Copies are mounted on a new machine
            how: "**Reported.** Google saw ARTEX start a machine without a key pair, with 17 copies of disks attached and a start script to collect from them.[^gtig]"
            see: "`RunInstances` with many `snapshotId` values."
            mitre: [T1578.002, T1005]
            scenario: as4
            hunts: [aws-disk-copies]
          - t: Copies are shared with another account
            how: "**Not reported** in a public case. AWS lists it as something to look for in attacks by agents.[^aws-artex]"
            see: "`ModifySnapshotAttribute` that adds an account number you don't know."
            mitre: [T1537]
            scenario: as4
            hunts: [aws-disk-copies]
        contain: a5
      - prod: RDS and other databases
        icon: db
        want: "Customer data, reached with a password from a secret, a settings file or a copy of the database. No switch on this site closes a database itself: change its main password and close its security group."
        paths:
          - t: A password from somewhere else
            how: "**Reported for a similar tool.** Arctic Wolf saw AntiFox try a password from a web server's settings on a production database.[^arctic]"
            see: "A sign-in in the log of the database itself, from a machine that never connects. CloudTrail doesn't show it."
            mitre: [T1552.001, T1213.006]
            scenario: as6
            hunts: [aws-secrets]
          - t: A copy is restored with a new password
            how: "**Not reported** in a public case. AWS lists a restored database, followed by a new main password and sign-ins, as something to look for.[^aws-artex]"
            see: "`RestoreDBInstanceFromDBSnapshot`, then `ModifyDBInstance`. Keep a snapshot of a restored database that isn't yours before you delete it."
            mitre: [T1578, T1537]
            hunts: []
        contain: a5
  - name: Pipelines, models and the organization
    items:
      - prod: Build pipelines and Terraform
        icon: branch
        want: "The trust that lets a build job into the cloud, and the state file that knows every password."
        paths:
          - t: A new branch gets the deployment role
            how: "**Reported.** Wiz saw ARTEX-Harvester use stolen repository access to make branches, let the build job sign in to the cloud, and carry off secrets and Terraform state.[^wiz-artex] Wiz doesn't say which cloud."
            see: "`AssumeRoleWithWebIdentity` with a branch in the subject that nobody knows."
            mitre: [T1199, T1552.001]
            scenario: as9
            hunts: [aws-web-tokens]
        contain: a2
      - prod: Bedrock and SageMaker
        icon: brain
        want: "Models to think with, on your bill and under your name."
        paths:
          - t: Stolen keys run the agents
            how: "**Reported.** Amazon read in the agents' own records that campaigns collected keys for AI services and used them for the search for more keys.[^aws-ti-artex] The agents took provider keys out of exposed AI gateways and applications, and put premium models ahead of general cloud rights.[^aws-ti-artex]"
            see: "A jump in use on the bill of that service. CloudTrail doesn't cover services outside AWS."
            mitre: [T1552, T1496.004]
            scenario: as13
            hunts: [aws-models]
          - t: Models in your account are listed
            how: "**Reported for a similar tool.** Arctic Wolf saw AntiFox list models, agents and knowledge bases in Bedrock.[^aws-arctic-blog]"
            see: "`ListFoundationModels` by an identity that never used Bedrock. If `InvokeModel` follows, someone else is thinking on your bill."
            mitre: [T1580, T1496.004]
            scenario: as13
            hunts: [aws-models]
        contain: a7
      - prod: CloudTrail and Organizations
        icon: gear
        want: "Silence, and an account that your organization can't reach."
        paths:
          - t: The log is looked at, or switched off
            how: "**Reported for a similar tool**, for looking: Exaforce saw its actor check the settings of CloudTrail.[^aws-exaforce] **Not reported** in a public case for switching off. AWS lists it, and trying to leave the organization, among the typical behaviour of agent frameworks, in a list of examples.[^aws-artex]"
            see: "`DescribeTrails` and `GetEventSelectors`, or `StopLogging` and `LeaveOrganization`."
            mitre: [T1685.002, T1526]
            scenario: as11
            hunts: []
        contain: a3
```

## What the products share

Nearly every way in ends in one of two things: a key that starts with `AKIA`, or a role session whose key starts with `ASIA`. That's why containment in AWS is short. [A1](#/a1) cuts the first, [A2](#/a2) the second, and [A3](#/a3) everything at once. The rest is finding out which ones the attacker holds. [What ends a stolen key or token](#/aws-tokens) has the details.
