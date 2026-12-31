---
id: start
path: /start
title: New here? Start with this
nav: New here? Start with this
group: Start here
desc: What this site is about, in plain words, and where to go next. It takes five minutes, and you don't need to know anything beforehand.
---

## What is going on

Since the summer of 2026, attackers use a program called **ARTEX**. In it, a team of AI agents does the break-in. One agent plans, and the others try the plans out, several at a time. They need seconds for what takes a person an hour, and they don't get tired. [What ARTEX is](#/artex) tells the whole story, with its sources.

Most of the time they don't break anything open. They **sign in**, with something they stole or found: a password, a key, or the proof of an earlier sign-in that a computer had kept.

## Why a new password isn't enough

Think of an office with a reception desk. You show your ID once and get a visitor badge. From then on, the doors look at the badge and no longer ask for your ID.

Computers work the same way. You sign in once and get a **token**, which is the badge. Somebody who copies your badge can walk around in your name. If you get a new ID, the copied badge still opens the doors. It stops when its time is up, or when the doors are told to refuse it.

That is why every page here answers two questions:

- What can they still open after you've locked the account?
- How do you close that too?

## The whole site in five steps

You don't have to read it all. Pick the step you're in. The menu has the same five steps, in the same order.

:::steps
:::

## Tell the site where your systems are

The row at the top of every page does that. When you change it, the menu changes too, and the page opens for the place you chose.

| Choose | If the trouble is in |
| --- | --- |
| Azure | Microsoft's cloud, Microsoft 365, and the sign-in for both, which is called Entra ID |
| AWS | Amazon's cloud |
| Google Cloud | Google's cloud |
| On-premises | Servers and computers in your own building that sign in with Active Directory |
| Other | What stands beside those: the VPN, backups, the machines that run virtual machines, GitHub or Okta |

## How to read a page

- **The line at the top** says where you are. Click any part of it to go back there.
- **Words on this page** explains the difficult ones. Click one to read what it means. [All of them](#/words) are on one page.
- **The numbered circles** are steps. Click a circle when the step is done. The site notes the time for your report, under **Steps done** at the top of the screen.
- **Values with a yellow mark**, such as the name of an account, are yours to fill in. Do it once, under [Incident details](#params), and every command on the site uses them.
- **Small raised numbers** lead to the source.
- **On paper.** Press Ctrl+P, or Cmd+P on a Mac, to print a page or to save it as a PDF. Do that with the first 15 minutes before you need them, because an attack can take the network down too.

Every command has a label that says what it does to your systems:

| Label | What it means |
| --- | --- |
| Read only | It only looks. Nothing changes |
| Reversible | It changes something, and one setting puts it back |
| Disruptive | People or programs will notice. Tell them first |
| Irreversible | It can't be undone. Get a second pair of eyes |

## What the letters mean

Codes such as K5 are short names for the kill switches, so that you can say one over the phone.

| Code | What it is |
| --- | --- |
| K1 to K10 | [Switches for Microsoft's cloud](#/cloud) |
| A1 to A8 | [Switches for AWS](#/aws) |
| G1 to G6 | [Switches for Google Cloud](#/gcp) |
| D1 to D10 | [Switches for your own network](#/onprem). The D is for domain |
| X1 to X5 | [Switches for everything else](#/other) |
| T1552 and the like | The number of an attack method in MITRE ATT&CK, a public list that all security teams use |

<!-- only: console -->
## Read it yourself, or let the console do it

Everything on these pages works without signing in anywhere. You read a step, copy the command and run it yourself.

The **console** is the second way, for Microsoft's cloud only. You sign in with your own Microsoft account, and it searches the logs, shows what was touched, and shuts things off when you approve. You can practice on a made-up company first, where nothing is real. The button **Sign in** at the top of the screen leads to both.

<!-- /only -->
## Where to go next

| You are | Read these |
| --- | --- |
| Under attack right now | The first 15 minutes, for [Azure](#/first15), [AWS](#/aws-first15), [Google Cloud](#/gcp-first15) or [your own network](#/onprem-first15) |
| Worried that somebody was here | The first check, for [Azure and Microsoft 365](#/check), [AWS](#/aws-check), [Google Cloud](#/gcp-check) or [Windows and Linux](#/onprem-check). You need no suspect |
| Sure that they were here | [Remove ARTEX](#/remove) |
| Running a small business, with nobody for IT | [What to do in your role](#/roles). It's a short list |
| A manager | [Before an attack](#/before), then what to [tell management](#/first15/tell-management-now-not-later) during one |
| Somebody who looks after the systems | [Before an attack](#/before), then **Set up your access and tools** in the menu |
| Somebody who watches the alerts | [All hunts](#/hunts), then [all attacks, step by step](#/scenarios) |
| Curious | [What ARTEX is](#/artex), then [one attack, minute by minute](#/run) |

> [!CAUTION]
> **Use this at your own risk.** You are responsible for every command you run from this site. Many of them exist to shut things off. Try them somewhere harmless first, and read the [disclaimer](#/disclaimer).
