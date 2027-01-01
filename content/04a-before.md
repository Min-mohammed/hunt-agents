---
id: before
path: /playbook/before-an-attack
title: "Preparation checklist: what to do before an attack"
nav: Preparation checklist
also: Before an attack
group: Get ready
desc: What to agree on, set up and practice while nobody is in your network. A list you can finish.
---

Is it quiet today? Then an hour here is worth more than a day during an attack.

In December 2026 Microsoft published a plan of ten steps for attacks run by AI agents,[^saf-prep] and a list of basic controls to go with it.[^saf-basics] This page is our short version, with the place on this site that helps. The numbers in brackets are Microsoft's. The full text is worth reading once.

Your ticks stay in this browser.

## The plan in ten steps

| Step | You're done when | Help on this site |
| --- | --- | --- |
| 1. One team | IT, security, business, legal and communications know who decides what, and have met | [Before you use a kill switch](#/kill/before-you-pull-one) |
| 2. Rules for your own AI agents | It's written down what they may do alone, who approves the rest, and how to stop one | [How to stop an AI agent](#/k4/agents) |
| 3. The smallest company that still works | The business has named the few things that must go on, and how they run without computers | |
| 4. The systems behind it | You know what those things need, down to sign-in, name lookups, hypervisors and backup | [Machines that control the rest](#/tier0/which-device-is-it) |
| 5. Those first | They have the strictest access, their own network, and somebody who watches them | [Isolate a tier 0 machine](#/tier0) |
| 6. Backups that hold | A copy exists that no administrator can delete, and you've restored a whole system from it, the directory included | [X4](#/x4), [backups in Azure](#/s17/backups) |
| 7. Help on call | A contract with an incident response company is signed, and your own people have roles and accounts for a long week | [Call for help early](#/first15) |
| 8. Practice | Management took part in an exercise this year, and the gaps it found are closed | [Practice](#/before/practice-on-your-real-systems) |
| 9. Sign-in that can't be phished | Everybody has it, administrators first, and the help desk checks who is calling | [Emergency Conditional Access policies](#/policies) |
| 10. Money for repairs | Finding and closing holes is somebody's daily job, not a project | |

## Agree on it now

- [ ] One person may order each cut without asking anybody, and so may a deputy. Both can be reached at three in the morning.
- [ ] The business has said yes in advance to the outages that a cut causes, and to the order in which things come back. (4)
- [ ] Updates for flaws that are being attacked can go in the same day, restart included. (37, 41) [Scenario 21](#/s21) shows what a week's delay costs.
- [ ] You know which authority to tell, how fast, and who does it. (8)
- [ ] Nobody counts on moving to a new, empty tenant. (6)
- [ ] There is a way to talk that needs neither your tenant nor your domain, and people have tried it.

## Administrators

- [ ] Fewer than five Global Administrators, with accounts that live only in the cloud and a sign-in that can't be phished. (9, 10, 12)
- [ ] Two emergency accounts with passkeys, an alarm on every use, and a test every 90 days. (11) [How to check them](#/prepare/check-your-way-back-in)
- [ ] The same for the domain: an emergency administrator that nobody uses, with its password on paper in a safe. [D1](#/d1) needs it.
- [ ] It's written down who owns the tenant and who pays for it. (14) [Billing roles](#/sweep/billing)
- [ ] Administrators of identity systems work from machines that do nothing else. (35)
- [ ] There is a page that says what to do when an administrator is taken over. (17) You can start from [scenario 12](#/s12).

## Everybody else

- [ ] Everyone has a second factor, and codes by text message, call or mail are gone. (18, 19)
- [ ] Old sign-in methods and device codes are blocked. (22) [Emergency Conditional Access policies](#/policies/flows) has both.
- [ ] Sign-in that can't be phished is rolled out before a policy demands it. (20) Each new policy is tried without being enforced first, so that it doesn't lock out your own people. (3, 23)

## Applications and AI agents

- [ ] Every important application has an owner with a name. (25)
- [ ] Ordinary users can't register applications, create tenants or approve applications they don't know. (29, 30) [K4](#/k4/freeze) has the setting.
- [ ] No passwords in code, pipelines or settings files. (32)
- [ ] Cancelling personal access tokens is a fixed step when somebody leaves, and tokens live only a short time. (33)
- [ ] No application can read every key vault. (34)
- [ ] Each AI agent has an identity of its own kind, a person who answers for it, and somebody who can [switch it off](#/k4/agents). (31)
- [ ] The steps for one application that was taken over are written down. (5) They include the wait before its secrets change: at least 90 minutes until its tokens run out, and about 24 hours for a managed identity. [Scenario 2](#/s2)

## Logs

- [ ] All important systems send their security events to one central place, where they are kept. (7, 40) Their own administrators can't change anything there.
- [ ] They stay for at least 90 days. A year is better. Entra ID alone keeps 7 days, or 30 with a paid license. (16) [Which ones to turn on](#/prepare/turn-on-the-logs-you-will-need)
- [ ] On domain controllers, changes to the directory and new processes are logged. Without that, some of [the hunts](#/hunts) find nothing.

## Machines

- [ ] Within an hour you can list everything that the internet reaches. (36)
- [ ] Web application firewalls block, instead of only writing down. (38)
- [ ] What the internet reaches can't reach the rest of your network freely. (39)
- [ ] Every machine has its own local administrator password. [D9](#/d9/local) shows how to check.
- [ ] Domain controllers, sync servers, hypervisors and backup servers accept administrators from a few named machines only.

## Practice on your real systems

Our scripts for your own domain only look, unless you change a setting. So you can rehearse on the real domain, and it finds things that a slide show doesn't.

| Try this | It shows |
| --- | --- |
| [Whether the scripts work from your machine](#/onprem/will-they-work-from-here) | Missing tools and rights, and controllers that wouldn't follow |
| [Who has power over the domain](#/d1/list) | Accounts that everybody has forgotten |
| [Are all controllers alike](#/d3/check) | Whether you could reset krbtgt today |
| [What else runs on the controllers](#/d4/agents) | Consoles that quietly control your domain |
| [What the policies start](#/d5/find) | Old scripts that anybody might edit |
| [Closing a controller, as a practice run](#/d4/close) | Whether your firewall rules would even count |

Then take one hour with the people who decide. Pick [a scenario](#/s15), read out the first alert, and ask only three questions. Who decides? What do we cut first? How do we know that it worked? Write down every "I'd have to ask".

## To read, watch and listen

- [The whole plan](https://learn.microsoft.com/en-us/security/saf/scenarios/minimize-damage/ai-enabled-attacks-overview), from Microsoft's Security Adoption Framework. The ten steps and the list of controls are two of its pages.
- [Cybersecurity Reference Architectures](https://learn.microsoft.com/en-us/security/zero-trust/microsoft-reference-architecture): Microsoft's diagrams, and common mistakes to compare yourself with.
- [Ask Microsoft Security](https://techcommunity.microsoft.com/event/microsoft-security-events/ask-microsoft-security-defending-against-artex-and-ai-powered-attacks/4581536): a recorded hour of questions about ARTEX, December 2026.
- [Azure Security Podcast, episode 136](https://azuresecuritypodcast.azurewebsites.net/episodes/Episode0136.html): what is going on right now, for the drive home.
