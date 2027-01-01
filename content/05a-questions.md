---
id: questions
path: /playbook/questions
title: Common questions about ARTEX
nav: Common questions
group: Learn how they attack
env: [azure, aws, gcp, onprem, other]
checked: 2026-12-31
desc: Is ARTEX malware, who made it, does blocking its addresses help, and what to do when you find the name in your logs. Short answers, with their sources.
---

## What is ARTEX?

ARTEX is a hacking tool in which AI agents do the work. It was made for testing how well systems are protected, with the owner's permission.[^fbi] Attackers use it without permission. One agent plans, others try things out with ordinary hacking programs, and all of them share what they find. [How it attacks](#/artex)

## Is ARTEX malware, or a group of hackers?

Neither. It's a program that anybody can run, and several groups that have nothing to do with each other use it. Microsoft names six groups,[^ms-artex] and Amazon has seen criminals use it for money.[^aws-ti-artex] So the name in a log tells you which tool was used, not who used it. The attackers who run it can still put malware on your machines.

## Who made it?

A developer who goes by Autumn-27 published it on GitHub in July 2026.[^fbi] In November 2026 the Chinese security company ThreatBook claimed to own it, and it sells a version called ARTEX Pro.[^ms-artex]

## Is it still available?

The original was taken off GitHub on 8 October 2026. Copies, changed versions and the paid one remain in use.[^fbi] Taking it down didn't end the attacks.

## What are AntiFox and ScopeWeaver?

Copies of ARTEX under another name. AntiFox began as a copy of ARTEX 0.1.1, and attackers have used it to steal keys for Amazon's cloud.[^q-antifox] ScopeWeaver is another copy.[^gtig] Search your logs for those names too. [How to recognize them](#/recognize)

## Which AI does it use?

Whichever one the attacker connects. It has none of its own. The copies that attackers ran mostly used models of the DeepSeek Flash family.[^fbi] The AI is called from the attacker's computer and not from yours, so blocking an AI service in your network doesn't stop them. If one of your **servers** suddenly talks to an AI service that it never needed, look into it. The FBI recommends that as well.[^fbi]

## How fast is it?

In some break-ins it took less than three hours to reach accounts with special rights.[^fbi] In one case, five minutes passed between finding a password in public code and reading a key vault.[^ms-secrets] Decide beforehand who may shut things off. [Preparation checklist](#/before)

## How do I know whether it was in my systems?

Start with the first check. It needs no suspect and no security product, and there is one for [Azure](#/check), [AWS](#/aws-check), [Google Cloud](#/gcp-check) and [Windows and Linux](#/onprem-check). It looks for the names. Then search for what it does, because the names can be changed. [How to recognize ARTEX](#/recognize) has both, also for Splunk, Elastic and plain log files. The [hunts](#/hunts) are for Microsoft Sentinel and Defender XDR. An empty answer is a good sign, but it doesn't prove that nobody was there.

## I found the name in my logs. What now?

Ask whether somebody ordered a test. If nobody did, treat it as an attack, even if the text says “authorized”: attackers put friendly words like that into it.[^q-psa] Then find out whether they got in. Many of these lines are only knocks on a closed door.

- Did a request succeed, or did a sign-in work? Go to the first 15 minutes for [Azure](#/first15), [AWS](#/aws-first15), [Google Cloud](#/gcp-first15) or [your own network](#/onprem-first15).
- Did everything fail? Keep the logs, close what they knocked on, and look for the same address and the same minutes in your other logs.

## Can I just block its addresses?

It helps a little, and not for long. VulnCheck saw ARTEX come from 36 addresses, and not one of them was on the public lists that it checked.[^q-vulncheck] Amazon saw the addresses change from one step to the next.[^aws-artex] The FBI says to check each address before you block it, because it may belong to somebody harmless by now.[^fbi] What ends an attack is taking away the accounts and keys that they hold. [Choose a kill switch](#/kill)

## Are updates enough?

No, but they close one of the doors. In the cases that Amazon handled, nearly half began with a key that lay around in the open, and about a third with the credentials of a cloud machine.[^aws-artex] No update takes back a stolen key. The good news comes from the British NCSC: good basic security prevents nearly everything that it has seen.[^q-ncsc]

## Is a new password enough?

No. Whoever is signed in already stays signed in for a while, and keys and apps have nothing to do with your password. [Why that is](#/start/why-a-new-password-isnt-enough), and what ends each of them for [Azure](#/tokens), [AWS](#/aws-tokens), [Google Cloud](#/gcp-tokens) and [your own network](#/onprem-tokens).

## Would anybody attack a small business?

Yes. In one operation that Unit 42 could read along with, the order was to take over small online shops.[^aws-unit42] The agents cost little and don't get bored, so being small no longer hides you. [What to do in your role](#/roles/a-small-business-without-an-it-department)

## Should we try ARTEX on ourselves?

Not by downloading it. At least one copy on Docker Hub had a back door that let strangers in, and it was fetched about 9,000 times.[^q-csa] If you want a test, order one from a company that you trust, with the scope and the hours in writing. Afterwards, compare its traces with [what you searched for](#/recognize).

## Is this about the coating on my ceiling?

No. Artex is also a brand of textured coating for walls and ceilings. This site is only about the hacking tool.
