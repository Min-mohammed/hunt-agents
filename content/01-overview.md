---
id: overview
path: /playbook
title: Contain ARTEX-type attacks in Azure and Microsoft Entra ID
nav: Overview
group: Get started
desc: See how each attack works, hunt it, cut it, prove the cut held, and close the door behind it.
---

This playbook is for responders who need to stop an AI-driven intrusion. The tabs at the top choose where: Azure and Entra ID, AWS, Google Cloud, on-premises, or other platforms. Each has its own attack scenarios, hunts for Microsoft Sentinel and Defender XDR, and kill switches. This page is about Azure and Entra ID. [AWS](#/aws-works), [Google Cloud](#/gcp-works) and [on-premises](#/onprem-works) each begin with a page like it.

Every scenario follows the same order: how the attack works, how to hunt it, how to contain it, how to prove the cut held, and how to prevent the next one.

It is one offline file. Values you enter stay in this browser.

> [!CAUTION]
> **Use this at your own risk.** You and your organization are solely responsible for every query, script and command you run from it. The author accepts no responsibility or liability. Read the [disclaimer](#/disclaimer) first.

:::startbox
:::

## Five rules that decide whether containment holds

1. **Contain at the resource, not at the token.** Outside the few services that support continuous access evaluation, nothing recalls an access token once it is issued.[^saf-app][^cae] Take away what the token can open instead. Removing an Azure role takes effect in up to 10 minutes, whoever holds the token.[^rbac-ts]
2. **Cut everything in one window.** ARTEX runs a planner that hands short tasks to several workers.[^td-artex] Close one path and the planner gets a new fact and tries another. Prepare every cut first, then fire them together.
3. **Cut access first, rotate secrets second.** In one real intrusion the defenders rotated a storage account's keys. The attacker's first call with a stolen service principal listed the new ones.[^td-rules]
4. **Do not delete first.** Azure RBAC keeps honoring a deleted managed identity's tokens until they expire, and you can't restore the identity.[^mi-faq] Microsoft and the FBI both advise against deleting enterprise apps as a first response, because you lose configuration and evidence.[^ms-storm0940][^fbi]
5. **Prove it by replay.** A containment step counts when a token taken before the cut is refused after it. See [Prove containment](#/prove).

## Why speed changes the plan

The attacker's steps are measured in seconds. Most identity controls are measured in minutes or hours. The gap between the two rows below is the reason this playbook starts at the resource.

:::speedchart
:::

## Attack scenarios

Know the product but not the scenario? [Attacks by product](#/products) lists every way in by Azure service — the question a customer usually asks first.

:::scenariotable
:::

## Kill switches

Use these when you can't tell what the attacker holds, or when scoped cuts keep failing. First choose where to cut, because a cut in one place doesn't reach the others. [Choose a kill switch](#/kill) helps if you aren't sure.

:::areas
:::

## What this playbook has and hasn't been tested against

- Every query ran against made-up logs and had to find the attack. Scripts ran against a simulated Azure and Entra ID tenant, on a simulated AWS and Google Cloud, or on real Linux, Docker, database and Kubernetes software.
- Commands for SQL Server, Exchange, Teams, SharePoint, AD FS, VMware, Cisco and a few others are the exception. They were only checked on paper.
- **Nothing here has run against a live tenant, in a real AWS account or Google Cloud project, or in a real company's network.** Rehearse in a lab before you use a script in production.
- Where Microsoft's documentation is silent, the page says so. [Limits and open points](#/limits) lists every one of those, with a way to test it.

> [!NOTE]
> This is an independent incident response playbook. It is not a Microsoft publication. Diagrams are original drawings, and log records shown in them are illustrations with made-up values.
