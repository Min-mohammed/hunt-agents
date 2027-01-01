---
id: roles
path: /playbook/by-role
title: What to do against ARTEX, in your role
nav: What to do in your role
group: Get ready
env: [azure, aws, gcp, onprem, other]
checked: 2026-12-31
desc: The few things that matter most for your job, the most urgent first, from a small business without an IT department to developers, managers and factories.
---

Find your own part and leave the rest. Your ticks stay in this browser.

> [!IMPORTANT]
> **Is it happening right now?** Then don't start here. Go to the first 15 minutes for [Azure and Microsoft 365](#/first15), [AWS](#/aws-first15), [Google Cloud](#/gcp-first15) or [your own network](#/onprem-first15).

## A small business without an IT department

- [ ] Turn on a second factor for every account, starting with mail and whoever can change settings. An app or a passkey is better than a text message.
- [ ] Let updates install by themselves, on computers, phones and the website.
- [ ] Keep one copy of your important files somewhere that your everyday account can't delete. Try once to get a file back.
- [ ] Ask whoever built your website or shop two questions. Is its administration page open to the whole internet? Who installs its updates, and how fast?
- [ ] Write three phone numbers on paper: your IT provider, your insurer, and your bank.
- [ ] In Britain, the NCSC recommends [Cyber Essentials](https://www.ncsc.gov.uk/cyberessentials/overview) as the least that every organization should have.[^q-ncsc]

## You run the systems

- [ ] List everything that the internet can reach, with a name behind each item. Take administration pages off the internet. The FBI puts this first.[^q-countershift]
- [ ] Install updates for flaws that are being attacked within hours, and first on what the internet reaches.[^q-countershift]
- [ ] Limit where your servers may connect to. A web server rarely needs the whole internet.[^q-countershift]
- [ ] Check that you can still get in when everything is locked: [Azure](#/prepare/check-your-way-back-in), [AWS](#/aws-prepare/check-your-way-back-in), [Google Cloud](#/gcp-prepare/check-your-way-back-in), [your own network](#/onprem-prepare/check-your-way-back-in).
- [ ] Go through the [preparation checklist](#/before) once. It has the whole list.

## You watch the alerts

- [ ] Search for [ARTEX's names and habits](#/recognize), as far back as your logs go. The tool came out in July 2026.
- [ ] Switch on the ready-made alerts for [Azure](#/detections), [AWS](#/aws-detections) and [Google Cloud](#/gcp-detections).
- [ ] Look for the one success among many failures. A burst of refusals that ends in a success is worth more than the thousand lines before it.
- [ ] Agree which cuts you may make alone at night. By the time everybody has been asked, [it may be over](#/run).

## You run cloud accounts

- [ ] Find keys that never expire, and replace them with sign-ins that do. In Amazon's cases, nearly half began with such a key.[^aws-artex]
- [ ] In AWS, require IMDSv2 on every machine. About a third began with the credentials of a machine, and the older version was what those machines had in common.[^aws-artex]
- [ ] See who and what can hand out rights, and take away what isn't used.
- [ ] Keep the logs where the administrators of the same account can't delete them.
- [ ] Practice one kill switch for each cloud: [Azure](#/cloud), [AWS](#/aws), [Google Cloud](#/gcp).

## You write software

- [ ] Search your code and its history for passwords and keys. Replace what you find, because deleting the line isn't enough. In one case, a password in public code led to a key vault in five minutes.[^ms-secrets]
- [ ] Stop new ones before they're saved, with a check that runs on every commit.[^q-ncsc]
- [ ] Check on the server, for every request, whether this person may see this record.[^q-countershift]
- [ ] Let nobody make themselves an administrator by adding a field to the sign-up form. Agents try that.[^gtig]
- [ ] Take source maps, API descriptions and test systems off the internet. The agents read them first and follow them like a map.[^u42-oct]
- [ ] Limit how often one account may look things up, export, pay or reset a password.[^q-countershift]

## You look after other companies' IT

- [ ] Your access is worth more than any single customer's. In October 2026, attackers used a vendor's apps to try to sign in to more than 2,250 customers.[^native] [How that attack works](#/s3)
- [ ] Give each customer accounts and keys of its own, so that one loss stays one loss.
- [ ] Know how to switch off your own access to every customer within minutes, and tell them how to do it without you.
- [ ] Agree now how you reach each customer when mail is down.

## You decide and pay

- [ ] Name one person, and a deputy, who may shut things off without asking. [Agree on it now](#/before/agree-on-it-now)
- [ ] Say yes in advance to the outages that this causes. Some break-ins needed less than three hours.[^fbi]
- [ ] Sign a contract for help before you need it, and ask your insurer which companies it accepts.
- [ ] Ask one question every month: which of our systems can the internet reach, and who owns each of them?
- [ ] During an attack, [this is what you should hear](#/first15/tell-management-now-not-later), and early.

## You handle the law or the press

- [ ] Write down which authorities you must tell, and by when. Under Europe's data protection law it is 72 hours from the moment you know that personal data was affected, where that's feasible.[^q-gdpr] Contracts and other laws can be faster.
- [ ] Have the time and place of every decision written down from the first minute. The site notes the time of each step that you tick, for the report.
- [ ] Prepare a first statement that says what you know, what you don't, and when you'll say more. Don't name the attacker because of the tool: [several groups use it](#/questions/is-artex-malware-or-a-group-of-hackers).
- [ ] Don't write about the attack in mail or chat that the attacker may be reading. Use the phone.

## You run a factory or a utility

- [ ] No controller may be reachable from the internet. Remote access goes through one gateway that you watch.[^q-countershift]
- [ ] Know how to separate the office network from the machines, and what still runs afterwards. Practice it with one connection first.[^q-countershift]
- [ ] Never cut a connection to equipment in operation without the people who run it.

## My data was in somebody else's break-in

- [ ] Change the password there, and everywhere else that you used the same one.
- [ ] Turn on a second factor for your mail first. Whoever has your mail can reset the rest.
- [ ] Be careful with messages about the break-in. Don't use the link in them: type the address yourself.
