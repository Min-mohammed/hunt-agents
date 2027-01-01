---
id: lists
path: /kill-switches/from-a-list
title: "Bulk containment: everything on your own list"
nav: Bulk containment from a list
also: Stop a whole list at once
group: Stop the attacker
desc: Do you have a list of users, apps, key vaults or other resources? This page turns it into a script that shuts all of them out.
---

Use this when you know which users, apps or resources to contain, and there are too many to click through. Drop in your list and copy the script, or take the script that reads a .csv file on your own server. If you can't name them, [choose a kill switch](#/kill) instead.

:::fromlist
:::

> [!CAUTION]
> **You are responsible for what you run.** Read the script and do the practice run first. These scripts were tested on a simulated tenant and not on a real one. See [what was tested](#/limits).

## Before you run it

Use PowerShell 7 on a clean computer. The scripts are written for Windows PowerShell 5.1 too, but they weren't tested there with the two real modules in one window. They need two modules from Microsoft:

```powershell risk=readonly title="Install the two modules once"
Install-Module Microsoft.Graph.Authentication, Az.Accounts -Scope CurrentUser
```

If you aren't signed in yet, the script opens the sign-in, also for a practice run. It asks for permissions that an administrator has to approve once for your tenant, and that approval stays behind. Do a practice run before you need one, and review the approval when the incident closes.

Your account needs the right roles for what is in the list:

| In your list | Role you need |
| --- | --- |
| Anything, the first time in this tenant | Someone who can approve the permissions, such as Cloud Application Administrator or Privileged Role Administrator[^admin-consent] |
| Users | User Administrator. Privileged Authentication Administrator if there are administrators among them[^revoke-user] |
| Their devices | Cloud Device Administrator[^revoke-user] |
| Apps | Cloud Application Administrator |
| Permissions of managed identities | Privileged Role Administrator |
| Azure roles, for anything in the list | Owner, or User Access Administrator with Key Vault Contributor, on every subscription. The second role is for vault access lists[^kv-roles] |
| To see which Entra roles stay | Directory Readers or Global Reader[^role-list] |
| Machines, web apps, vaults, storage and the rest | Contributor on them |

You can only take away what you can see. If your account doesn't see a subscription, the script can't find what is in it. To cover all of them, [elevate your access](#/k6/elevate) first.

## What the script does for you

- It leaves alone the account you run it with, apps that Microsoft owns, and your emergency accounts if you filled in their object IDs. If it can't look up your account, a real run stops before it changes anything and asks for the ID. A practice run says so and goes on.
- It stops before it changes anything if you're signed in to another tenant than the one in your [incident details](#params). Without a tenant ID there, it can't check, and it says so in red.
- It works in a fixed order: users, apps, managed identities, machines and web apps, Azure roles, vaults, storage, then the rest.
- It writes every step to a .csv log, and the way back, for what can be undone, to a second file. Every run has its own, and the undo puts back one run at a time. It skips changes that failed. It restores what was there: an owner, a role or an address that the attacker added comes back too, so read its practice run first. It can't bring back sessions, passwords, keys, secrets, certificates or federated credentials. For an account that was disabled in Active Directory, it only prints the command that enables it.
- It keeps going when one item fails, and shows the failures in red. Run the practice run again at the end to see what is still open.

## What it can't do

- **Roles and vault access that come from a group stay.** If "Remove Azure roles" is ticked, the script names the group, and you decide. [K5, step 3](#/k5/groups) shows how for roles. For a vault, take the group off its access list.
- **Azure roles that somebody can still switch on stay, and the script doesn't list them.** [Scenario 8, step 1](#/s8/evict) shows how to find them.
- **Roles in Entra ID stay.** If "Remove Azure roles" is ticked, the script lists the ones given directly to each user, app or identity, so that you can [remove them](#/s3/role). It doesn't look for roles that come from a group or that somebody can still activate. Permissions of a machine's or web app's identity stay too, unless you list that identity itself.
- **An Azure role granted just now can be missed.** The search the script uses runs a little behind.[^arg-lag] Do another practice run later.
- **Kudu may keep running after you stop a web app.** The Kudu project's own page, from 2017, says that Stop leaves that site running.[^kudu-stop] [Close its network](#/s4/scm) too.
- **Stolen copies still work until you change them.** A secret read from a vault dies only at the system that issued it. See [everything in a key vault was read](#/vault).
- **Tokens that were already issued run on.** Hold before you give anything its rights back: 25 hours if a managed identity, a machine or a web app is in the list, and at least 90 minutes otherwise. Some tokens live longer: see [how long tokens live](#/tokens).
- **Guests keep their sessions.** They sign in at their own organization, so disabling them here is what counts. See [K2, step 3](#/k2/guests).

Then [prove that the containment works](#/prove).

## Lists it can read

One item on each line, with column names or without. A line that it can't place, such as an unknown type or a secret inside a vault, is skipped and shown. These work as they are:

| List | Where to get it |
| --- | --- |
| Users | Entra admin center, Users, Download users |
| Apps | Entra admin center, Enterprise applications, Download (Export) |
| Vaults, storage, machines and other resources | Azure portal, All resources, Export to CSV |
| Anything from Resource Graph | A query that returns `id` or `name`, and `type` |
| Your own | A `Type` column and an `Id` column, as in the template |

An Excel workbook has to be saved as CSV first. For apps, use the application ID, because two apps can have the same name.
