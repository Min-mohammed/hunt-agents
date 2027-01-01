---
id: recover
path: /reference/recover
title: Restore normal operations
nav: Restore normal operations
also: Get back to normal
group: Check and recover
desc: Change passwords and keys in the right order, bring people and services back in small groups, and take your own temporary changes out.
---

Start here only when every line under [How to know you're done](#/prove/exit-criteria) is true. Recovery opens doors again, and each one should open onto a room you've checked.

## Rotate in this order

Whoever has one of these can read or replace the ones below it. So start at the top. If you start lower, the attacker reads your new passwords with an old key.

| Order | What | Why here | Where |
| --- | --- | --- | --- |
| 1 | Emergency accounts and administrators | They can change everything else | [Scenario 12](#/s12) |
| 2 | Federation certificate and directory sync identity | Either one can create an administrator | [Scenario 15](#/s15) |
| 3 | krbtgt and domain administrators, if a domain controller was reached | Forged tickets outlive password changes | [D3](#/d3) and [D1](#/d1) |
| 4 | Deployment identities, pipeline secrets and access tokens | They write to production | [Scenario 16](#/s16/rotate) |
| 5 | Secrets in Key Vault, at the system that issued them | A new version in the vault changes nothing on its own | [Compromised key vault](#/vault) |
| 6 | Storage keys, database passwords and service keys | They open one service each, so they come after everything that can open several | [Contain one Azure service](#/services) |
| 7 | Machine keys of web servers | Whoever has them can run commands on the server again | [Scenario 21](#/s21/keys) |
| 8 | User passwords and sign-in methods | After the systems that check them are clean | [Scenario 11](#/s11/reset) |

## Rebuild, don't clean

- **Machines.** Replace any host that ran attacker code. Use an image from before the first bad event, with patches.
- **Managed identities.** Create new user-assigned identities with the smallest roles that work. Don't give the old ones their roles back until the hold is over.
- **Applications.** Redeploy from reviewed source, on a clean build agent. Compare the result with what was running.
- **Containers.** Rebuild images and check digests before you turn deployment automation back on.

## If no domain controller can be trusted

When the attacker ruled every controller, or destroyed them, the domain has to come from a backup. Microsoft's guide has all the steps.[^forest-recovery] Read it before you need it, because these points can't be repaired on the day:

- **The backup.** You need one for each domain, made with a tool that knows Active Directory, of a controller that can write. Take one from before the first bad event. It brings back the accounts of that day, also the ones that the attacker already had.
- **The passwords of that day.** You need the one for a domain administrator and the one for restore mode (DSRM). Keep old ones for as long as you keep the backup.
- **A network that leads nowhere.** Restore one controller there and look at it before anything else can reach it.
- **The old controllers stay off for good.** One that comes back brings the old data with it.

Then change every administrator password, reset krbtgt twice, replace the passwords of group managed service accounts, and install all other controllers new.

## Bring directory sync and federation back

Don't reconnect the old servers. Build a **new installation** of Entra Connect on a clean server, and of AD FS if you still need it. Take neither the old database nor the old certificates along. Read the list of pending changes in staging mode before you let sync write. If a domain controller was reached, finish [on-premises lockdown](#/d10) first, or the domain hands the cloud straight back.

## Bring people back in rings

Don't let everybody in at once. The [full lockdown page](#/k10/coming-back) says which group comes first. For each person:

1. Confirm who they are, by video or in person, not by email.
2. Check or replace their device.
3. Reset the password, remove old sign-in methods, and register a passkey.
4. Turn the account on and move it out of the blocking policy.
5. Watch their sign-ins for a week.

## Open the doors in this order

1. Lift the lockdown: turn off the policies that start with **IR-01**, then the ones for AI agents that start with **IR-04**, then the one that starts with **IR-05**. If you shut out service providers with [K9](#/k9), **IR-09** goes last, once they have shown that they are clean. Watch sign-ins for an hour after each. The ones for agents need [their own script](#/k4/undo). On-premises there is [an order of its own](#/onprem/undo-in-the-opposite-order).
2. Keep the [emergency Conditional Access policies](#/policies). Update the named locations, so that branch offices and people at home aren't refused. If you want to go back to security defaults instead, [K1](#/k1/undo) says what has to be off first.
3. Let people at high risk help themselves again, once their sign-in methods are clean. This replaces the block with a password change:

```powershell risk=reversible title="High user risk: from block to password change"
& {
$ErrorActionPreference = 'Stop'
$p = Get-MgIdentityConditionalAccessPolicy -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Block users at high risk' | Select-Object -First 1
if (-not $p) { throw 'No policy has the name IR - Block users at high risk, so nothing was changed.' }
Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $p.Id -BodyParameter @{
    displayName     = 'Password change at high user risk'
    grantControls   = @{ operator = 'AND'; builtInControls = @('mfa', 'passwordChange') }
    sessionControls = @{ signInFrequency = @{ isEnabled = $true; authenticationType = 'primaryAndSecondaryAuthentication'; frequencyInterval = 'everyTime' } }
} -ErrorAction Stop
"changed $($p.DisplayName)"
}
```

4. Move every administrator to a **cloud-only** account, Global Administrators first. A synced administrator ties the cloud to the domain.

## Take out what you put in

Stopping an attack leaves things behind too. Each of these is a risk if it stays.

- [ ] Conditional Access policies whose name starts with `IR`, once their job is done. Some start with `IR-01`, others with `IR - `. Rename the ones you keep.
- [ ] The named locations `IR - Corporate network`, `IR - Attacker addresses` and `IR trusted egress`, once no policy uses them.
- [ ] Your elevated access at the root scope.
- [ ] The consent you gave to Microsoft Graph PowerShell, and extra roles on your responder account.
- [ ] Locks and policies named `ir-`, after the owner agrees.
- [ ] Network groups and rules named `ir-`.
- [ ] Firewall rules named `IR close`, on every machine you closed. Its way back is in `C:\Program Files\IR` on that machine.
- [ ] The on-premises accounts you made for yourself, once the named administrators are back.
- [ ] The Group Policy `IR Stop spread between machines`. Better: keep it, and give it a name of your own.
- [ ] The quarantine management group, once it's empty.
- [ ] The test identity (canary) from your [checks](#/prove), its token files and its secrets.
- [ ] Exported state files, moved to evidence storage and deleted from laptops.
- [ ] App management restrictions. Keep the ones on foreign service principals and custom passwords.

## Delete what you kept

During the incident you disabled things instead of deleting them. Now decide, one at a time, with the evidence copied:

- Attacker-created apps, service principals, users and roles.
- The compromised managed identities, after the hold.
- Rogue virtual machines, snapshots, runbooks and AI deployments. Check the bill for the ones you missed.

A deleted app, service principal or user can be restored for 30 days.[^entra-backup] Don't count on it after that. An app registration that works in several tenants isn't removed by itself, so delete it for good if it was the attacker's.[^app-purge] A deleted managed identity can't be restored at all.[^mi-faq]

## Close the doors

These five changes break the most steps across the scenarios:

1. **No long-lived client secrets.** Use managed identities or federation, and block new secrets with an app management policy.[^app-policy]
2. **Public access off** on vaults, storage and databases.
3. **No permanent administrator rights.** Activate Azure and Entra roles for hours, with approval and phishing-resistant sign-in.
4. **One identity per workload**, with rights on the one resource it needs.
5. **Logs on and off-site.** Key Vault, storage, Graph activity and sign-ins, sent to a workspace the workload's owners can't delete.

Before you call it finished, go through these too. They follow Microsoft's list.[^ms-contain] The details are ours:

- [ ] Only **administrators** can **consent** to apps. Users can ask, and someone looks. [K4](#/k4/freeze) has the setting.
- [ ] **Guests** see as little as possible, and only named roles can invite them. [K9](#/k9) shows who is there now.
- [ ] Self-service password reset is on for users, after their sign-in methods were checked. It stays off for administrators.
- [ ] Basic publishing credentials are off on every web app, with [scenario 4, step 1](#/s4/basic).
- [ ] Administrators work from locked-down **workstations** that do nothing else: no mail, no browsing, no local admin.
- [ ] Domain controllers, certificate servers, AD FS and Entra Connect servers in Azure sit in a **resource group of their own**. Nobody who runs ordinary servers has a role on it, or above it.
- [ ] Those servers have **immutable** backups, in a vault that [their own administrators can't change](#/s17/backups).
- [ ] [Billing roles](#/sweep/billing) are down to the people who need them.

### Rights inside the domain

The list on [D1](#/d1/list) shows who can take over the domain directly. It doesn't show the way there in two or three steps: who may reset the password of an administrator's service account, or who runs a server that an administrator signs in to. Free tools draw those ways for you. BloodHound shows them as a map,[^bloodhound] and PingCastle writes a report with the worst ones on top.[^pingcastle] Run them from a clean machine, and keep the results to yourself, because an attacker uses the same map.

For servers and the domain, go through the [preparation checklist](#/before). It has Microsoft's own list, with the setting behind each line.

Then rehearse. Pick one scenario, run its attack steps with a test identity, and time your team from the first alert to the last refused token.
