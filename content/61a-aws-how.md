---
id: aws-how
path: /aws/run-a-script
title: "AWS: how to run a script, step by step"
nav: How to run a script
group: Stop the attacker
env: aws
slot: how
desc: For somebody who has never used AWS. Which page to open, where to paste, what a good answer looks like, and how to undo it.
---

You need a web browser and an administrator's sign-in to AWS. There is nothing to install. The scripts for AWS run in **CloudShell**, a command window inside Amazon's website.

If you're in the middle of an attack and nobody here has that sign-in, call the person who set up your AWS account first. Without it, no script on this site can help.

## The whole thing in seven steps

1. **Sign in** to the AWS console and check the account number.
2. **Open CloudShell**, the square with `>_` in the bar at the top.
3. **Fill in** your [incident details](#params) on this site, once. The account number and the stolen key then stand in every script.
4. **Copy** the script with the button in its top right corner, and **paste** it into CloudShell. Press Enter.
5. **Read** what the practice run says. It changes nothing.
6. **Do it for real**: change `RUN=no` to `RUN=yes`, and paste the whole script again.
7. **Read the last lines.** They say whether it worked, and which file you need for the way back.

The rest of this page explains each step.

## Open the command window

Work on a clean computer, with an account that the attacker never touched. A CloudShell keeps the files of whoever uses it, so don't open the one of a stolen account.

1. **Go to your company's sign-in page for AWS.** Many companies have one that ends in `awsapps.com/start`. After you sign in, choose **Accounts**, then the account, then the name of a role such as `AdministratorAccess`.[^run-aws-portal] Without such a page, go to [console.aws.amazon.com](https://console.aws.amazon.com/).
2. **Check where you are.** Open the menu with your name, top right. The account number there has 12 digits. It has to be the account where the attacker is. If it isn't, choose **Switch role** in the same menu,[^run-aws-switch] or go back to your sign-in page.
3. **Choose the region**, beside your name. That is the part of the world where the machine or the secret is, such as `us-east-1`. Users and roles are the same in every region.
4. **Select the CloudShell icon**, a small square with `>_`, in the bar at the top. Or type `CloudShell` in the search box.[^run-aws-start]
5. **Wait** until a line ends with `$`. That can take a minute the first time.

To be sure who you are, type this and press Enter:

```bash risk=readonly title="Who am I, and in which account?"
aws sts get-caller-identity
```

`Account` is the number of the account. `Arn` ends with your role and your name.

**It doesn't open?** Then your role isn't allowed to use CloudShell. Ask for the policy `AWSCloudShellFullAccess`,[^run-aws-start] or use a computer that has bash, `jq` and version 2 of the AWS command line.

## Fill in, copy and paste

1. **Fill in** your [incident details](#params). Below each field stands where to find the value. A script shows what is missing with a dashed line around it.
2. **Look at the first lines of the script.** They hold its settings, and each one says what it means. If you have to change one, paste the script into Notepad first, or into TextEdit on a Mac with **Format**, **Make Plain Text**. Never use Word, because it changes the quotation marks.
3. **Copy all of it**, from the first bracket to the last. The button in the script's top right corner does that, also when only part of it is shown.
4. **Click into CloudShell and paste** with Ctrl+V, or Cmd+V on a Mac. A window may show you the text again and ask. That is a safety check of Amazon's. Choose **Paste**.[^run-aws-paste]
5. **Press Enter.**

## What you'll see

This is the practice run of [A1](#/a1/cut), for a user called `build`:

```text title="A practice run. Nothing was changed"
User arn:aws:iam::123456789012:user/build
  access key AKIAIOSFODNN7EXAMPLE  Active, made 2026-03-02T09:14:00+00:00
Practice run. With RUN=yes these keys and credentials go off, and build is denied everything, also in sessions that are open now.
```

Is that the right user? Then change `RUN=no` to `RUN=yes` in Notepad, copy all of it, and paste it again.

| It says | That means | Do this |
| --- | --- | --- |
| `Practice run` | Nothing was changed | Read it, then run it with `RUN=yes` |
| `STOPPED, nothing was changed` | Something isn't right yet. The rest of the line says what | Correct it, and paste all of it again |
| `You're signed in to account …, not …` | You're in the wrong account | Switch to the account in the script |
| `AccessDenied` | Your role may not do this | Use a stronger role, or call somebody who has one |
| `FAILED`, `STILL ON` or `Not finished` | It worked only in part | Read which one failed, and run it again |
| `command not found` | Only part of the script was copied, or you aren't in CloudShell | Copy all of it with the button |

Then run the cut again after 15 minutes. [Amazon needs that long](#/aws/how-long-a-cut-takes) until it holds everywhere.

## The account above the others

[Freezing a whole account](#/a3) and [stopping the AI models](#/a7) work from above. Those two scripts run in your organization's **management account**. That is the account that pays for the others.

1. Sign in the same way, but choose the management account.
2. Open CloudShell there. The number in the menu with your name is now a different one from the number in the script, and that's right.
3. In the script, `ACCOUNT` is the account to freeze. `KEEP` is the role that you keep working with in that account.

You don't know which account it is? In any account of the organization, `aws organizations describe-organization --query Organization.MasterAccountId` shows its number.

## Keep the files, and undo

Most cuts write a file or a folder that holds how things were, and the undo reads it. Its name usually begins with `before-`, and the script's last lines say it.

- **See your files:** type `ls` and press Enter.
- **Take a copy:** choose **Actions**, then **Download file**, and type the file's name. If you opened CloudShell in the lower part of the console, open it in a tab of its own first, because the small one has no download.[^run-aws-start]
- **Undo:** open CloudShell in the same region, change `RUN=no` to `RUN=undo`, and paste the script again. Read the page's part about undo first. It says what has to be safe before you do.

Each region keeps files of its own, for 120 days after your last visit.[^aws-shell]

> [!IMPORTANT]
> CloudShell closes after 20 to 30 minutes in which nobody presses a key, even when a script is still running.[^aws-shell] Press a key now and then during a long one, such as the trace.

## Talk to a Kubernetes cluster

Lines that begin with `kubectl` give orders to a cluster (EKS). CloudShell has the program.[^run-aws-tools] Tell it which cluster, with your own two names:

```bash risk=readonly title="Connect CloudShell to a cluster"
aws eks update-kubeconfig --region {{AWS_REGION}} --name CLUSTER
kubectl get nodes
```

The second line should list machines. `Unauthorized` means that the cluster doesn't know your role. Then somebody who runs it has to help. If nothing answers, the cluster can probably only be reached from inside its own network.

## Open a window on a machine

A few scripts have to run on the machine itself. Open **EC2**, **Instances**, tick the machine, and select **Connect**. Choose **Session Manager**, then **Connect** again. A window opens in your browser, if the machine is set up for it.[^run-aws-ssm] If it isn't, ask its owner how they get in.

## Search the logs with Athena

The searches in SQL read the files that CloudTrail writes. Athena is the page for that. It needs a table once:

1. Open **CloudTrail**, then **Event history**, and select **Create Athena table**.
2. Choose the bucket that your trail writes to, and select **Create table**. Write down the name of the table. This way doesn't work for the trail of a whole organization.[^run-aws-table]
3. Open **Athena** in the same region. If it asks for a place for the results, choose a bucket of your own.
4. Select **+**, paste the search, put the name of your table into it, and select **Run**.

The page [Detection rules](#/aws-detections) says what else the searches need.
