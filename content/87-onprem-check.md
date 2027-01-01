---
id: onprem-check
path: /on-premises/first-check
title: "Was ARTEX here? A first check for Windows and Linux"
nav: "First check: was ARTEX here?"
group: Find the attacker
env: onprem
slot: check
checked: 2026-12-31
desc: Two scripts, one for Windows and one for Linux, that look on a computer for its name and for ways back in. Nothing to fill in, and nothing changes.
---

You don't need a suspect for this, and no security product. Each script looks on one computer: in the running programs, the services, the tasks, the accounts, the usual folders and the logs. It works on a server in your building, and just as well on one in Azure, AWS or Google Cloud.

## Which computers first

You don't have to check all of them. Go down this list, and stop when somebody has to sleep:

1. Every server that people can reach **from the internet**: websites, shops, portals.
2. The **database servers** behind them. ARTEX has run its commands through SQL Server more than once.[^r-huntress][^r-sophos]
3. Your **domain controllers**, the servers that check everybody's password.
4. Any computer that behaves strangely.

> [!TIP]
> **Never done this before?** [How to run a script](#/onprem-how) starts at the Start menu. There is nothing to fill in here. Copy it, paste it, press Enter.

## On Windows

```powershell risk=readonly title="Was ARTEX on this Windows computer?" file=machine-first-check.ps1
```

## On Linux

```bash risk=readonly title="Was ARTEX on this Linux server?" file=linux-first-check.sh
```

## What the answer means

Both scripts print three lists: its name on this computer, its name in the visits to the website, and what is new in the last 30 days.

| You see | What it means | Do this |
| --- | --- | --- |
| `FOUND` in **list 1** | Something here carries a name that ARTEX has used | Don't delete it yet. [Cut the computer off the network](#/x2), then [remove ARTEX](#/remove) |
| `FOUND` in **list 2** only | It knocked on your website. Most websites see this | Look at what those addresses asked for, and whether the server answered |
| Something in **list 3** that nobody can explain | A way back in, with ARTEX or without | [The first 15 minutes](#/onprem-first15) |
| A line that says you **aren't an administrator** or aren't root, or `NOT READ` at the end | Part of the answer is missing | On Windows, open PowerShell with **Run as administrator**. On Linux, type `sudo -i` first |
| **Nothing** in lists 1 and 2 | A good sign, and no proof. Most of what it does leaves nothing on a computer | Read list 3, then [run the hunts](#/hunts) |

**A name can be innocent.** A company, a product or a colleague can be called Artex, and your own files can start with `zz`. Look at the date and the folder before you wake anybody.

**You found something on one computer?** Then check the others that the same accounts sign in to.

> [!NOTE]
> The script for Windows ran on Windows Server 2022 with Microsoft Defender switched on: on a quiet machine, on one with planted traces, and without administrator rights. The one for Linux ran on Ubuntu 24.04 and AlmaLinux 9. The planted traces come from [public reports](#/remove/what-it-leaves-on-a-computer), not from a real break-in.
