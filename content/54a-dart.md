---
id: dart
path: /reference/dart-guidance
title: Checked against Microsoft DART
nav: Checked against DART
group: "Reference"
desc: Every step of DART's containment guidance for agentic intrusions, where it is in this playbook, and where we do it differently.
---

Microsoft's Detection and Response Team published its containment and recovery guidance for AI-driven intrusions on 14 December 2026,[^dart] with a step-by-step version on Microsoft Learn.[^dart-learn] This page follows their order. The right column is where to do it here. **New** marks what this playbook didn't have before the comparison.

This is our reading of their guidance. DART hasn't reviewed it.

## Before you act

| DART's step | Here |
| --- | --- |
| Agree who approves disruptive actions, and who decides on notification | [Before you pull one](#/kill) and [Call for help early](#/first15) |
| Export logs and record the current settings | [Save the state](#/prepare) |
| Prove the emergency accounts, and exclude them everywhere | [Check your way back in](#/prepare) |
| Alert on every sign-in by an emergency account | **New.** [Check your way back in](#/prepare) |
| Register the emergency accounts' keys again | **New.** [K10, the hold](#/k10/hold) |
| Talk where the attacker can't listen | [The first 15 minutes](#/first15) |
| Turn on app governance | **New.** [Prepare](#/prepare) |

## Phase 1. Contain the applications

| DART's step | Here |
| --- | --- |
| Named locations for attacker addresses and for your own network | **New.** [Emergency policies, step 1](#/policies/places) |
| Block apps from attacker addresses, and apps at high risk | **New.** [Emergency policies, step 2](#/policies/apps) |
| Record the app's owners, credentials and permissions | [Scenario 2, step 1](#/s2/record) |
| Turn off sign-in, then deactivate the registration | [Scenario 2, step 2](#/s2/disable) |
| Remove all owners | **New** as a script. [Scenario 2, step 2](#/s2/disable) |
| Delete the client secrets | [Scenario 2, step 5](#/s2/creds) |
| Keep the app off for 90 minutes | [Scenario 2, step 6](#/s2/hold) |
| Allow a day for managed identities | [K5, the hold](#/k5/hold) |
| Rotate the secrets the app could read | [Scenario 2, step 7](#/s2/rotate) |
| Remove permissions it doesn't need, prefer certificates or federation, turn it on, watch it | **New.** [Scenario 2, step 8](#/s2/return) |
| Take Key Vault roles at the root away from apps | **New.** [Sweep, step 2](#/sweep/root) |

## Phase 2. Isolate identity

| DART's step | Here |
| --- | --- |
| CAP 1. MFA for all users | [Scenario 10, step 2](#/s10/mfa) |
| CAP 2. Phishing-resistant MFA for administrators | **New.** [Emergency policies, step 3](#/policies/admins) |
| CAP 3. Access only from corporate locations | [K1, step 2, second tab](#/k1/block) |
| CAP 4. Block legacy authentication | [Scenario 10, step 3](#/s10/legacy) |
| CAP 5 and 6. MFA at sign-in risk, block at high user risk | **New.** [Emergency policies, step 4](#/policies/risk) |
| CAP 7. Block device code flow | **New** as a script. [Emergency policies, step 5](#/policies/flows) |
| CAP 8. Block Graph command-line tools and Graph Explorer | [K4, step 4](#/k4/tools). **New:** Graph Explorer |
| CAP 9. Security info only from trusted places | **New.** [Emergency policies, step 6](#/policies/methods) |
| CAP A. Teams and Exchange for critical staff only | **New.** [K1, step 2, third tab](#/k1/block) |
| CAP B. Block everyone else | [K1, step 2](#/k1/block) |
| CAP C. Block all workload identities | [K5, step 5](#/k5/ca) |
| Revoke every session | [K2, step 1](#/k2/revoke) |
| Reset every administrator, with their identity confirmed | **New** as a script. [Scenario 12, step 5](#/s12/passes) |
| Review access in Bastion, Intune, Defender, Purview, Exchange and Key Vault | **New.** Sweep, steps [2](#/sweep/root), [4](#/sweep/bastion), [7](#/sweep/intune), [8](#/sweep/defender) and [9](#/sweep/mailroles) |
| Shut down Entra Connect and AD FS | We only paused sync. **New:** shutting down [Entra Connect](#/s15/sync) and [AD FS](#/s15/adfs) |

## Phase 3. Take back control

| DART's step | Here |
| --- | --- |
| Domain names | [Scenario 12, step 3](#/s12/domains) |
| Owners of apps and service principals | [Scenario 9, step 4](#/s9/owners) |
| Roles on management groups, subscriptions and resource groups | [Scenario 8, step 2](#/s8/roles) |
| Azure Arc: remote access, machine configuration, extensions | **New.** [Sweep, step 5](#/sweep/arc) |
| Data Factory | **New.** [Sweep, step 6](#/sweep/factory) |
| Storage roles, keys and containers | [Scenario 7](#/s7/rotate) |
| Automation and App Service | [Scenario 8, step 6](#/s8/others) |
| New and changed machines and networks | **New.** [Sweep, step 1](#/sweep/changes) |
| Intune: antivirus, configuration, scripts | **New.** [Sweep, step 7](#/sweep/intune) |
| Defender for Endpoint: alerts, unsigned scripts | **New.** [Sweep, step 8](#/sweep/defender) |
| Mail: connectors, analyzer, forwarding, delegates, investigations, priority accounts, overrides | **New.** [Sweep, step 10](#/sweep/mail) |

## Phase 4. Harden before you reconnect

| DART's step | Here |
| --- | --- |
| Admin-only consent, guest limits, self-service reset, workstations | **New** as a list. [Recover and close](#/recover) |
| Fewer than five full administrators | [Scenario 12](#/s12) |
| User Access Administrator at the root | [Scenario 12, step 2](#/s12/root) |
| No self-service reset for administrators | **New.** [Scenario 12, step 5](#/s12/passes) |
| No basic publishing credentials | [Scenario 4, step 1](#/s4/basic) |
| SharePoint, OneDrive and Teams sharing | **New.** [Sweep, step 11](#/sweep/sharing) |
| Billing and Enterprise Agreement access | **New.** [Sweep, step 3](#/sweep/billing) |
| A group of their own, and immutable backups, for identity servers | **New** as a list. [Recover and close](#/recover) |

## Phase 5. Reconnect and watch

| DART's step | Here |
| --- | --- |
| Lift the lockdown policies and watch closely | **New** as an order. [Recover and close](#/recover) |
| Change user risk from block to password change | **New.** [Recover and close](#/recover) |
| Update the named locations | **New.** [Recover and close](#/recover) |
| Move administrators to cloud-only accounts | [Recover and close](#/recover) |
| Reconnect Entra Connect and AD FS from new installations | **New.** [Recover and close](#/recover) |

## Where we do it differently

| DART says | We do | Why |
| --- | --- | --- |
| Wait 90 minutes for app tokens to run out | [Remove the Azure roles](#/s2/strip) at once, and hold as well | A token without roles opens nothing in Azure after 10 minutes.[^rbac-ts] Ninety minutes is a long time for an agent |
| Create the new client secret while the app is still off | [No new credential](#/s2/return) until the hold is over, and then not a secret | If the attacker still has a way to read it, the new one is lost too |
| Block the Graph tools with a Conditional Access policy | [Disable the tools](#/k4/tools) in your tenant | Policies apply to the service that is called, and not to the calling tool.[^ca-apps] DART itself notes that there's no public guidance for this one[^dart] |
| Restrict access to corporate locations as a baseline | A [kill switch option](#/k1/block), and never a reason to skip MFA | In the public lab run, an exception for the office network gave the agents an administrator[^mizan2] |
| Shut down AD FS together with Entra Connect | [Turn the domains to managed](#/s12/domains) first | Otherwise everyone in those domains is locked out, responders included |
| Turn on app governance at the start of the response | [Before an incident](#/prepare) | It can take 10 hours to show anything[^app-gov] |
| Self-service password reset for all users | [After their sign-in methods are checked](#/recover) | An attacker who added a phone number could reset the password again |

## What we have that DART's guidance doesn't cover

[Managed identity tokens](#/s1) that outlive the machine, [Kubernetes](#/s6), [pipelines](#/s16), [AI services](#/s13), [web shells](#/s18), closing the [network on data services](#/k7), [other tenants](#/k9), and [proving that a stolen token is dead](#/prove).
