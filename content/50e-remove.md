---
id: remove
path: /playbook/remove-artex
title: Remove ARTEX from your systems
nav: Remove ARTEX
group: Check and recover
env: [azure, aws, gcp, onprem, other]
checked: 2026-12-31
desc: What there is to remove, in which order, what it leaves on computers and in the cloud, and what to do if ARTEX itself runs on one of yours.
---

**In most attacks there's no program to uninstall.** ARTEX usually runs on a server of the attacker, and comes to you over the internet with stolen passwords and keys. So deleting files doesn't get rid of it. You get rid of it by taking away every way in, and then taking out what it left behind.

> [!IMPORTANT]
> **Is it still going on?** Don't start here. Go to the first 15 minutes for [Azure](#/first15), [AWS](#/aws-first15), [Google Cloud](#/gcp-first15) or [your own network](#/onprem-first15), and come back when the attacker is shut out.

## The six steps, in this order

1. **Save the proof.** Copy the logs before you do anything that can't be undone. But don't wait for a long copy to finish while somebody is still inside: shut the doors first.[^q-psa] Police, insurers and whoever helps you will ask for the logs, and some are gone after 7 days.
2. **Shut every way in, within the same few minutes.** The agents work side by side. If you close one door, the others go on, and one of them opens the first again. [Why that is](#/artex/how-the-engine-works-and-why-partial-containment-fails)
3. **Take out what they left**: accounts, keys, rights, tasks, programs, files. The tables below say where to look.
4. **Change every password and key that they could have read.** Do it after step 3. If you do it before, they read the new ones too.
5. **Check that they're really out**, from the outside and in the logs.
6. **Open up again**, one group after the other, and keep watching for two weeks.

> [!WARNING]
> **Switch things off first, and delete them later.** The FBI says not to delete the registration of an app as a first step, and to save its settings before you do anything final.[^q-psa] A switched-off account or a stopped service can't hurt you, and it can still tell you what happened.

## Where each step is on this site

| Your systems | 2. Shut every way in | 3. Take out what they left | 5. Check |
| --- | --- | --- | --- |
| Azure and Microsoft 365 | [The first 15 minutes](#/first15), then [the switches](#/cloud) | [Look for what they left behind](#/sweep) | [Azure](#/prove) |
| AWS | [The first 15 minutes](#/aws-first15), then [the switches](#/aws) | [New users, roles and trust](#/as11) | [AWS](#/aws-prove) |
| Google Cloud | [The first 15 minutes](#/gcp-first15), then [the switches](#/gcp) | [New accounts, keys and owners](#/gs11) | [Google Cloud](#/gcp-prove) |
| Windows and Linux servers | [The first 15 minutes](#/onprem-first15), then [the switches](#/onprem) | [Tunnels, tasks and other leftovers](#/s20), and [pages on a web server](#/s18) | [Your own network](#/onprem-prove) |
| VPN, Okta, GitHub, hypervisors | [The switches](#/other) | The page of each one | On the same page |

Step 4 is the same everywhere: start with the administrators, and work down. [The order, and why](#/recover/rotate-in-this-order)

## What it leaves on a computer

These traces come from public reports. The scripts of the [first check](#/onprem-check/on-windows) look for most of them. Copies of ARTEX change the names, so a computer without them isn't proven clean.

| Trace | Where | Reported by |
| --- | --- | --- |
| Files that start with `artx_` | `C:\Windows\Temp` | Huntress[^r-huntress] |
| Scripts that start with `artx` | `C:\Users\Public` | Huntress[^r-huntress] |
| Files that start with `zz`, such as `zzorig.txt`, or `zz` and a number ending in `.jsp` | `/tmp` on a Linux web server | Huntress[^r-huntress] |
| Jobs with names such as `zz201_136494` | SQL Server, and its messages in the Windows log for applications (event 208) | Huntress[^r-huntress] |
| `Write-Output OKQUOTED` | The Windows log for PowerShell (event 600) | Huntress[^r-huntress] |
| `echo ==EC2==` or `echo ==WEBCONFIG==` | The list of programs that ran, in your security product | Huntress[^r-huntress] |
| SQL Server (`sqlservr.exe`) starts a command window (`cmd.exe`) | The same list | Huntress[^r-huntress] |
| Accounts such as `artex-i28722` | Your website's list of users | VulnCheck[^q-vulncheck] |
| A back door called AdaptixC2, under a random name | Anywhere. Its SHA-256 is `527b66e91b4b7d382fadffc6127e07b0c0543ef1c2d18ac0f16dfde9da8934d5` | Sophos[^r-sophos] |
| A small PHP page that runs commands | A folder that the website or a backup share can write to | Sophos[^r-sophos] |

**Found one?**

1. [Cut the computer off the network](#/x2), but leave it on. What's in its memory is gone when it goes off.
2. Write down the name, the folder and the time. Copy the file only if you know how, and don't open it.
3. Search your other computers for the same name and the same minutes.
4. **Set the computer up new** instead of cleaning it, if somebody ran commands on it as an administrator. You can't see everything that such a person changes. Use an image from before the first bad event. [Rebuild, don't clean](#/recover/rebuild-dont-clean)
5. If you can't do that today, [switch off the tasks, services and accounts](#/s20/hosts) that they made, one by one.

## What it leaves in the cloud

There are hardly any files. Look for these instead, and switch off what nobody can explain:

- **New keys on programs and accounts that you already had.** The easiest one to miss, because nothing new appears in any list of accounts.
- **New accounts, and old ones with more rights.** Look at the day when they got them.
- **Trust in somebody else's account or company.** It lets them in without any password of yours.
- **New machines, containers and functions**, often in a region where you have nothing else.
- **Rules that forward mail**, and new phones or keys to sign in with.
- **Logs that were switched off.** Switch them on again first, or you won't see them come back.

The [first check](#/check) lists most of these for [Azure](#/check), [AWS](#/aws-check) and [Google Cloud](#/gcp-check).

## If ARTEX itself runs on one of your computers

This is rare, and there are two ways it happens. Somebody in your company installed it to try it, or an attacker uses your server to attack others. At least one copy on Docker Hub had a back door that let strangers in as administrator.[^q-csa]

| Look for | Reported by |
| --- | --- |
| A folder `/opt/artex/`, and a program that listens on port 8787 | Sophos, on an attacker's server[^r-sophos] |
| Containers with names that start with `artex-worker-`, a file `/usr/local/bin/artex-exec-wrap`, and port 8788 | UnderDefense[^r-underdefense] |
| Images called `tomicdd/artex` or `congdonglinux/artex`, the ones with the back door | Cloud Security Alliance[^q-csa] |

1. **Ask who installed it.** If it was a test that somebody ordered, get that in writing, with the dates.
2. **Cut the computer off the network, and leave it on.** Its folders show which systems it attacked and which passwords it had. If it attacked others from your server, they need to know, and your lawyers should hear it first.
3. **Save a copy of the disk**, if somebody can do that.
4. **Set the computer up new.** Don't just remove the container or the folder.[^q-csa]
5. **Change every password and key that was on that computer** or that anybody typed there. That includes the keys for the AI service that it used.

## When you're done

You're done when all of these are true. Not before, even if it's quiet, because the agents can wait.

- [ ] Every way in that you found is shut, and you tried each one from the outside.
- [ ] Every account, key, right, task and program has an owner, and that person has confirmed it.
- [ ] Every password and key that they could have read is changed.
- [ ] The logs are on, and nothing new came in 14 days.
- [ ] The door that they came in through first is closed, and not only what they did afterwards.

The last one is forgotten most often. If you don't know how they came in, [start with the attacks](#/scenarios) and look for the one that fits.

**You need help?** [Who to call, and in which country](#/first15/call-for-help-early).
