---
id: lists
path: /kill-switches/from-a-list
title: Stop everything on your own list
nav: Stop a whole list at once
group: Stop the attacker
desc: Do you have a list of users, apps, key vaults or other resources? This page turns it into a script that shuts all of them out.
---

Use this when you know which users, apps or resources to contain, and there are too many to click through. Drop in your list and copy the script, or take the script that reads a .csv file on your own server. If you can't name them, [choose a kill switch](#/kill) instead.

:::fromlist
:::

> [!CAUTION]
> **You are responsible for what you run.** Read the script and do the practice run first. These scripts were tested on a simulated tenant and not on a real one. See [what was tested](#/limits).

## Before you run it

Use PowerShell 7 or Windows PowerShell 5.1 on a clean computer. The scripts need two modules from Microsoft:

```powershell risk=readonly title="Install the two modules once"
Install-Module Microsoft.Graph.Authentication, Az.Accounts -Scope CurrentUser
```

If you aren't signed in yet, the script opens the sign-in. Then your account needs the right roles for what is in the list:

| In your list | Role you need |
| --- | --- |
| Users | User Administrator. Privileged Authentication Administrator if there are administrators among them[^revoke-user] |
| Their devices | Cloud Device Administrator[^revoke-user] |
| Apps | Cloud Application Administrator |
| Permissions of managed identities | Privileged Role Administrator |
| Azure roles, for anything in the list | User Access Administrator or Owner, on every subscription |
| Machines, web apps, vaults, storage and the rest | Contributor on them |

You can only take away what you can see. If your account doesn't see a subscription, the script can't find what is in it. To cover all of them, [elevate your access](#/k6/elevate) first.

## What the script does for you

- It leaves alone your own account, your emergency accounts, and apps that Microsoft owns.
- It stops before it changes anything if you're signed in to another tenant than the one in your [incident details](#params).
- It works in a fixed order: users, apps, managed identities, machines and web apps, Azure roles, vaults, storage, then the rest.
- It writes every step to a .csv log, and the way back to a second file.
- It keeps going when one item fails, and shows the failures in red. Run the practice run again at the end to see what is still open.

## What it can't do

- **Roles that come from a group stay.** The script names the group, and you decide. [K5, step 3](#/k5/groups) shows how.
- **Stolen copies still work until you change them.** A secret read from a vault dies only at the system that issued it. See [rotate what was read](#/s1/rotate).
- **Tokens that were already issued run on.** Hold before you give anything its rights back: 25 hours if a managed identity is in the list, and 90 minutes otherwise.
- **Guests keep their sessions.** They sign in at their own organization, so disabling them here is what counts. See [K2, step 3](#/k2/guests).

Then [prove that the containment works](#/prove).

## Lists it can read

One item on each line, with column names or without. These work as they are:

| List | Where to get it |
| --- | --- |
| Users | Entra admin center, Users, Download users |
| Apps | Entra admin center, Enterprise applications, Download (Export) |
| Vaults, storage, machines and other resources | Azure portal, All resources, Export to CSV |
| Anything from Resource Graph | A query that returns `id` or `name`, and `type` |
| Your own | A `Type` column and an `Id` column, as in the template |

An Excel workbook has to be saved as CSV first. For apps, use the application ID, because two apps can have the same name.
