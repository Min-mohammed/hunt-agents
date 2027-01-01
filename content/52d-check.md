---
id: check
path: /playbook/first-check
title: "Was ARTEX here? A first check for Azure and Microsoft 365"
nav: "First check: was ARTEX here?"
group: Find the attacker
slot: check
checked: 2026-12-31
desc: Five places to look when you have no suspect and no alert. About half an hour, in your browser, and nothing changes.
---

You don't need a suspect for this, and no security product. You look in five places for its name, and for doors that somebody opened lately. Everything here only reads.

You need an account that may read the logs of your company. The role is called **Reports Reader**, and an administrator has it anyway.[^r-entra-filter] For the third and fourth place, you need an account that may see your Azure.

> [!IMPORTANT]
> Microsoft keeps these logs for 7 days, or for 30 if you pay for Entra ID P1 or P2.[^r-entra-days] So look today, and save the files. If your logs go to Microsoft Sentinel or Defender XDR, run [this search](#/check/if-you-have-sentinel-or-defender) too, because it goes back further.

## 1. Did it sign in?

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com/) and go to **Entra ID**, **Monitoring & health**, **Sign-in logs**.
2. Set **Date** to the longest time that it offers.
3. Select **Download**, then **JSON**. Download the four lists that don't have “authentication details” in their names: interactive, non-interactive, application and managed identity.[^r-entra-download]
4. Open each file in Notepad, or in any program that can search. Press Ctrl+F, and look for `artex`, `artx`, `antifox` and `scopeweaver`.

**A hit** in the line `userAgent` means that a program gave that name when it signed in. Read the line with the name of the account, and the one with the error code: `0` means that it got in.

## 2. Did somebody open a way back?

Attackers add their own key to a program that you trust, or make themselves an administrator. The same place in the menu has a second log for that.

1. Go to **Entra ID**, **Monitoring & health**, **Audit logs**.
2. Set **Date** to the longest time, and **Activity** to one line of this table after the other.[^r-entra-names]

| Activity | What it means | Is it yours? |
| --- | --- | --- |
| `Update application - Certificates and secrets management` | A program got a new key | Ask the person in **Initiated by** |
| `Add service principal credentials` | The same, for a program's account in your company | Ask the same person |
| `Consent to application` | Somebody allowed a program to read data | Do you know the program? |
| `Add app role assignment to service principal` | A program got rights of its own | Same question |
| `Add member to role` | Somebody became an administrator | Do you know why? |
| `Add user` | A new account | Does the person work for you? |
| `User registered security info` | A new phone or key to sign in with | Ask the person, by phone |

A line that nobody can explain is worth more than a hit on the name. Write down the time, the account and the address.

## 3. Does something in Azure have its name?

```kql title="Everything in Azure that is named after ARTEX"
resources
| union resourcecontainers
| where name matches regex @'(?i)(^|[^a-z])(arte?x|antifox|scopeweaver)' or tostring(tags) matches regex @'(?i)(^|[^a-z])(arte?x|antifox|scopeweaver)'
| project name, type, resourceGroup, subscriptionId, location, tags, id
```

**No rows** is the normal answer.

## 4. Who got rights in Azure lately?

```kql title="Every right that somebody got in the last 30 days"
authorizationresources
| where type =~ 'microsoft.authorization/roleassignments'
| where todatetime(properties.createdOn) > ago(30d)
| extend roleId = tolower(extract('[^/]+$', 0, tostring(properties.roleDefinitionId)))
| join kind=leftouter (
    authorizationresources
    | where type =~ 'microsoft.authorization/roledefinitions'
    | project roleId = tolower(name), role = tostring(properties.roleName)
) on roleId
| project created = todatetime(properties.createdOn), role = coalesce(role, roleId), who = tostring(properties.principalId), whoIs = tostring(properties.principalType), madeBy = tostring(properties.createdBy), scope = tostring(properties.scope)
| order by created desc
```

Look at `Owner`, `Contributor` and `User Access Administrator` first. `who` and `madeBy` are numbers. Paste one into the search box at the top of the Entra admin center, and it shows the name. Your own deployments make such rows too.

## 5. Is it on your servers?

Azure doesn't look inside your machines. For each server that can be reached from the internet, run the [check for Windows and Linux](#/onprem-check). It works the same in Azure.

## If you have Sentinel or Defender

This search looks for the known traces in many logs at once.

{{query:ioc-sweep}}

## What the answer means

| You found | What it means | Do this |
| --- | --- | --- |
| Its name, and it **got in** | Treat it as an attack until somebody proves that they ordered a test | [The first 15 minutes](#/first15) |
| Its name, but every try **failed** | It knocked. Most companies on the internet see this | Save the logs. Look for the same address in the other lists |
| A new key, right or account that **nobody can explain** | Somebody opened a way back, with ARTEX or without | [The first 15 minutes](#/first15) |
| **Nothing** | A good sign, and no proof. Names are easy to change, and the logs are short | [Search for what it does](#/hunts), and [get ready](#/before) |

> [!NOTE]
> The two searches ran on Microsoft's own search engine with made-up data. The clicks come from Microsoft's documentation. Neither was tried in a real company's account, so a name in the menu can differ from yours.
