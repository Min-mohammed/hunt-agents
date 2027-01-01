---
id: policies
path: /reference/emergency-policies
title: Emergency Conditional Access policies
nav: Emergency Conditional Access policies
also: Emergency sign-in rules
group: Stop the attacker
desc: Rules that make it harder to get in while you shut the rest. Softer than a kill switch, and faster than finding every account.
---

A [kill switch](#/kill) stops everyone. These policies stop the ways in that an attacker likes best, and most people keep working. Turn them on in the same window as your cuts. They are checked when someone signs in, and when an app renews its token.[^ca-when] A token that was already issued runs on, so [revoke sessions](#/k2) afterwards.

Microsoft's guidance lists nine baseline policies for an active attack.[^ms-contain] This is where each one is:

| Policy | Where |
| --- | --- |
| MFA for everyone | [Scenario 10, step 2](#/s10/mfa) |
| Phishing-resistant MFA for administrators | [Step 3](#/policies/admins) |
| Only from your own network | [K1, step 2, second tab](#/k1/block) |
| No legacy authentication | [Scenario 10, step 3](#/s10/legacy) |
| Fresh MFA at medium or high sign-in risk | [Step 4](#/policies/risk) |
| No access at high user risk | [Step 4](#/policies/risk) |
| No device code sign-in | [Step 5](#/policies/flows) |
| No Graph command-line tools | [K4, step 5](#/k4/tools). A policy can't do this one |
| Security info only from your own network | [Step 6](#/policies/methods) |

> [!IMPORTANT]
> Every script leaves out your two emergency accounts. Check the IDs in your [incident details](#params) first, and sign in with both accounts before you start. Only the policy in [step 3](#/policies/admins) starts in report-only mode. All the others are switched on as soon as you create them, for administrators and responders too. Read the warning in [step 4](#/policies/risk) before you run it.

:::step places | Name the places | 5 min | Nothing yet. The next steps use them | reversible
```powershell risk=reversible title="Create two named locations: your network, and the attacker's addresses"
$corp = New-MgIdentityConditionalAccessNamedLocation -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    displayName   = 'IR - Corporate network'
    isTrusted     = $false
    ipRanges      = @(@{ '@odata.type' = '#microsoft.graph.iPv4CidrRange'; cidrAddress = '{{IR_EGRESS}}' })
}
$bad = New-MgIdentityConditionalAccessNamedLocation -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    displayName   = 'IR - Attacker addresses'
    isTrusted     = $false
    ipRanges      = @(@{ '@odata.type' = '#microsoft.graph.iPv4CidrRange'; cidrAddress = '{{ATTACKER_IP}}/32' })
}
$corp, $bad | Select-Object Id, DisplayName
```

If you already made the second one in [scenario 10](#/s10/block), don't make it again. `isTrusted` stays off on purpose. Older policies may skip MFA for every trusted location, and an attacker inside your network would profit from that.

The list of attacker addresses is only useful while it's current. Add each new one as you find it:

```powershell risk=reversible title="Add an address to the list, and keep the ones that are there"
& {
$ErrorActionPreference = 'Stop'
$new = '<address>/32'
$bad = Get-MgIdentityConditionalAccessNamedLocation -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Attacker addresses' | Select-Object -First 1
if (-not $bad) { throw 'Stopped. There is no location with the name IR - Attacker addresses, so make it first.' }
$all = @($bad.AdditionalProperties.ipRanges | ForEach-Object { $_.cidrAddress }) + $new | Select-Object -Unique
Update-MgIdentityConditionalAccessNamedLocation -NamedLocationId $bad.Id -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    ipRanges      = @($all | ForEach-Object { @{ '@odata.type' = $(if ($_ -match ':') { '#microsoft.graph.iPv6CidrRange' } else { '#microsoft.graph.iPv4CidrRange' }); cidrAddress = $_ } })
} -ErrorAction Stop
"$($all.Count) addresses on the list"
}
```

Attackers change addresses quickly. Treat this as a filter, and never as the cut.
:::

:::step apps | Refuse apps that sign in from the wrong place or look stolen | Minutes | New tokens for your own apps, from known attacker addresses or at high risk | disruptive
This needs Workload Identities Premium licences.[^ca-wi] If you have none, start a trial on the Workload ID page of the Microsoft Entra admin center,[^wi-trial] or disable the apps with [K4](#/k4).

```powershell risk=disruptive title="Two policies for apps: attacker addresses, and high risk"
& {
$ErrorActionPreference = 'Stop'
$bad = Get-MgIdentityConditionalAccessNamedLocation -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Attacker addresses' | Select-Object -First 1
if (-not $bad) { throw 'Run step 1 first.' }
$block = @{ operator = 'and'; builtInControls = @('block') }
$apps  = @{ includeServicePrincipals = @('ServicePrincipalsInMyTenant'); excludeServicePrincipals = @() }

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block apps from attacker addresses'
    state         = 'enabled'
    conditions    = @{
        applications       = @{ includeApplications = @('All') }
        clientApplications = $apps
        locations          = @{ includeLocations = @($bad.Id); excludeLocations = @() }
    }
    grantControls = $block
} | Select-Object Id, DisplayName, State

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block apps at high risk'
    state         = 'enabled'
    conditions    = @{
        applications               = @{ includeApplications = @('All') }
        clientApplications         = $apps
        servicePrincipalRiskLevels = @('high')
    }
    grantControls = $block
} | Select-Object Id, DisplayName, State
}
```

What they don't cover: vendor apps, multitenant apps and managed identities. A policy assigned to a group doesn't apply to the apps in that group either, so name the apps themselves.[^ca-wi]
:::

:::step admins | Require phishing-resistant MFA from administrators | Minutes | Admin sign-ins with a password, a code or a push | disruptive
Every administrator needs a passkey, Windows Hello for Business or a certificate that is set up as multifactor **before** this is enforced. A Temporary Access Pass doesn't satisfy it.[^ca-strength]

```powershell risk=reversible title="Create it in report-only mode"
& {
$ErrorActionPreference = 'Stop'
$names = 'Global Administrator', 'Privileged Role Administrator', 'Privileged Authentication Administrator', 'Security Administrator',
         'Conditional Access Administrator', 'Application Administrator', 'Cloud Application Administrator', 'Hybrid Identity Administrator',
         'Authentication Administrator', 'User Administrator', 'Helpdesk Administrator', 'Password Administrator', 'Billing Administrator',
         'Exchange Administrator', 'SharePoint Administrator', 'Intune Administrator'
$roles = @(Get-MgRoleManagementDirectoryRoleDefinition -All -ErrorAction Stop | Where-Object DisplayName -in $names | ForEach-Object { $_.TemplateId })
"$($roles.Count) of $($names.Count) roles found"
if (-not $roles) { throw 'Stopped. No role was found, so no policy was made.' }

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Phishing-resistant MFA for administrators'
    state         = 'enabledForReportingButNotEnforced'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeApplications = @('All') }
        users          = @{ includeRoles = $roles; excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @(); authenticationStrength = @{ id = '00000000-0000-0000-0000-000000000004' } }
} | Select-Object Id, DisplayName, State
}
```

That ID is the built-in **Phishing-resistant MFA** strength, the same in every tenant. Once each administrator has signed in with the new method, set `state` to `enabled`.
:::

:::step risk | Act on what Microsoft already suspects | Minutes | Sign-ins and accounts that ID Protection rates as risky | disruptive
This needs Entra ID P2.[^ca-signin][^ca-user]

> [!WARNING]
> Both policies are switched on as soon as you create them. In the Entra admin center, open **ID Protection**, **Risky users** first. An administrator or responder who is at high risk there is locked out by the second policy. People who haven't registered for MFA are refused at a risky sign-in.[^ca-signin] If you can wait, set `state` to `enabledForReportingButNotEnforced`, look at the sign-in log, and then enable them.

```powershell risk=disruptive title="Fresh MFA for risky sign-ins, no access for users at high risk"
$who = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName     = 'IR - MFA every time for risky sign-ins'
    state           = 'enabled'
    conditions      = @{ clientAppTypes = @('all'); applications = @{ includeApplications = @('All') }; users = $who; signInRiskLevels = @('medium', 'high') }
    grantControls   = @{ operator = 'OR'; builtInControls = @('mfa') }
    sessionControls = @{ signInFrequency = @{ isEnabled = $true; authenticationType = 'primaryAndSecondaryAuthentication'; frequencyInterval = 'everyTime' } }
} | Select-Object Id, DisplayName, State

New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block users at high risk'
    state         = 'enabled'
    conditions    = @{ clientAppTypes = @('all'); applications = @{ includeApplications = @('All') }; users = $who; userRiskLevels = @('high') }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
} | Select-Object Id, DisplayName, State
```

In normal times a user at high risk is asked for a new password. During an attack, block instead, as Microsoft's guidance does.[^ms-contain] An attacker who holds the session and has added a sign-in method could pass the password change. [Restore normal operations](#/recover) turns it back.

> [!NOTE]
> A clean risk score proves nothing. Keep hunting for accounts that ID Protection didn't notice.
:::

:::step flows | Turn off device code sign-in | Minutes | Tricking someone into approving the attacker's sign-in | disruptive
```powershell risk=disruptive title="Block device code flow and authentication transfer"
New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Block device code flow'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes      = @('all')
        applications        = @{ includeApplications = @('All') }
        authenticationFlows = @{ transferMethods = 'deviceCodeFlow,authenticationTransfer' }
        users               = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}'); excludeGroups = @() }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
} | Select-Object Id, DisplayName, State
```

Some meeting room systems, shared screens and command-line tools sign in this way.[^ca-teams-dc] Put the object ID of a group with your meeting room accounts in `excludeGroups`, and nothing else. Your own `az login --use-device-code` stops too.
:::

:::step methods | Protect the registration of sign-in methods | Minutes | An attacker adding their own phone or passkey | disruptive
```powershell risk=disruptive title="Refuse new security info from outside your network"
& {
$ErrorActionPreference = 'Stop'
$corp = Get-MgIdentityConditionalAccessNamedLocation -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Corporate network' | Select-Object -First 1
if (-not $corp) { throw 'Run step 1 first.' }
New-MgIdentityConditionalAccessPolicy -BodyParameter @{
    displayName   = 'IR - Security info only from the corporate network'
    state         = 'enabled'
    conditions    = @{
        clientAppTypes = @('all')
        applications   = @{ includeUserActions = @('urn:user:registersecurityinfo') }
        users          = @{ includeUsers = @('All'); excludeUsers = @('{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}') }
        locations      = @{ includeLocations = @('All'); excludeLocations = @($corp.Id) }
    }
    grantControls = @{ operator = 'OR'; builtInControls = @('block') }
} | Select-Object Id, DisplayName, State
}
```

People who work from home can't register a method while this is on. That includes setting up Windows Hello for Business, or Platform SSO on a Mac, on a new or rebuilt computer.[^ca-secinfo] It doesn't remove methods the attacker already added. [Scenario 11, step 4](#/s11/methods) does.
:::

:::step check | Check that they work | 5 min | Nothing. This is a check | readonly
```powershell risk=readonly title="List the emergency policies, and any that would catch your emergency accounts"
$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}'
Get-MgIdentityConditionalAccessPolicy -All | Where-Object { $_.DisplayName -like 'IR*' } | ForEach-Object {
    $p = $_
    $isForApps = [bool]$p.Conditions.ClientApplications.IncludeServicePrincipals
    [pscustomobject]@{
        Policy  = $p.DisplayName
        State   = $p.State
        Missing = if ($isForApps) { '-' } else { @($keep | Where-Object { $_ -notin $p.Conditions.Users.ExcludeUsers }) -join ', ' }
    }
} | Format-Table -AutoSize
```

`Missing` should be empty or a dash. Then sign in as a test user from outside, and with both emergency accounts.
:::

## Undo

```powershell risk=reversible title="Turn off the policies on this page"
& {
$ErrorActionPreference = 'Stop'
$mine = 'IR - Block apps from attacker addresses', 'IR - Block apps at high risk', 'IR - Phishing-resistant MFA for administrators',
        'IR - MFA every time for risky sign-ins', 'IR - Block users at high risk', 'IR - Block device code flow', 'IR - Security info only from the corporate network'
$found = @(Get-MgIdentityConditionalAccessPolicy -All -ErrorAction Stop | Where-Object DisplayName -in $mine)
$failed = 0
foreach ($p in $found) {
    try {
        Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $p.Id -State 'disabled' -ErrorAction Stop | Out-Null
        "$(Get-Date -Format o) turned off $($p.DisplayName)"
    } catch { $failed++; "FAILED, still as it was: $($p.DisplayName). $($_.Exception.Message)" }
}
if (-not $found) { 'No policy has one of these names, so nothing was changed. Look for policies that were renamed.' }
elseif ($failed) { "FAILED: $failed of $($found.Count) policies are still as they were" }
else { "$($found.Count) policies turned off" }
}
```

Most of them are worth keeping. Rename those and move them into your normal policy set.
