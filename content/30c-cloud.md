---
id: cloud
path: /kill-switches/cloud
title: Azure and Entra ID kill switches
nav: Kill switches
also: All Azure switches
group: "Cloud kill switches"
desc: Ten switches for Microsoft's cloud. What each one really stops, and what keeps working.
---

These act on Entra ID, Microsoft 365 and Azure. They don't reach a domain controller or a server in your own building. For those, use the [on-premises switches](#/onprem). [AWS](#/aws) and [Google Cloud](#/gcp) have switches of their own.

:::switches cloud
:::

:::board cloud
:::

> [!IMPORTANT]
> No switch, and no combination of switches, takes back a secret that was already copied. Keys, connection strings and passwords die only when you change them at the system that issued them. If the attacker opened a key vault, [this is how to do that for everything in it](#/vault).

## What each switch stops

Select the things the attacker holds. The column totals show how many each switch stops in full, and below that how many it stops partly. They are a first guide, not an answer. A switch that stops only part of something can still be the right one, so select a cell to see why.

```matrix for=cloud
cols: [k1, k2, k3, k4, k5, k6, k7, k8, k9]
rows:
  - id: ck
    t: Browser cookie or refresh token
    s: From a person in your tenant
    icon: user
    v:
      k1: [stop, Refused the next time it is used to get a token.]
      k2: [stop, Reset within a few minutes.]
      k3: [stop, Refused as soon as the account is off.]
      k4: ["no", User sign-ins don't need a third-party app.]
      k5: ["no", Users aren't workload identities.]
      k6: [part, "The cookie works, but Azure refuses the user because the roles are gone."]
      k7: ["no", The session doesn't depend on your network.]
      k8: ["no", "The user can still sign in to everything outside that subscription."]
      k9: ["no", This person belongs to your own tenant.]
  - id: ut
    t: User access token
    s: Already issued
    icon: key
    v:
      k1: ["no", "It runs until it expires, 60 to 90 minutes, or longer with continuous access evaluation."]
      k2: [part, "Up to 15 minutes for Exchange, SharePoint, Teams and Graph. Elsewhere it runs until it expires."]
      k3: [part, "Up to 15 minutes for Exchange, SharePoint, Teams and Graph. Elsewhere it runs until it expires."]
      k4: ["no", The token belongs to a user.]
      k5: ["no", The token belongs to a user.]
      k6: [part, "Dead for Azure within 10 minutes. Microsoft 365 isn't affected."]
      k7: [part, Data services refuse it from outside.]
      k8: [part, "Changes are refused. Reads and deletes still work if the role is there."]
      k9: ["no", This person belongs to your own tenant.]
  - id: sec
    t: Client secret or certificate
    s: "Or a federated credential"
    icon: app
    v:
      k1: ["no", Policies for users don't apply to apps.]
      k2: ["no", Apps have no sessions to revoke.]
      k3: ["no", An app isn't a user.]
      k4: [stop, "Refused in your tenant. The secret still works in other tenants unless you deactivate the app."]
      k5: [part, "It still gets tokens, but Azure refuses them. The policy step also blocks single-tenant apps registered in your tenant."]
      k6: [part, Azure refuses it in that subscription.]
      k7: ["no", It signs in to Entra ID from anywhere.]
      k8: ["no", The app lives in the tenant and not in the subscription.]
      k9: ["no", Cross-tenant settings cover people and not app credentials.]
  - id: at
    t: App-only token
    s: Already issued
    icon: key
    v:
      k1: ["no", Policies for users don't apply to apps.]
      k2: ["no", Apps have no sessions to revoke.]
      k3: ["no", An app isn't a user.]
      k4: [part, "One lab saw Graph refuse it in one to two minutes. Azure accepts it until it expires."]
      k5: [part, "Azure refuses it within 10 minutes, or several hours for data access given on a management group. Graph needs K4."]
      k6: [part, Azure refuses it in that subscription.]
      k7: [part, Data services refuse it from outside.]
      k8: [part, "Changes are refused. Reads and deletes still work if the role is there."]
      k9: ["no", Cross-tenant settings cover people and not app tokens.]
  - id: mi
    t: Managed identity token
    s: "Lives about 24 hours"
    icon: tag
    v:
      k1: ["no", Conditional Access doesn't cover managed identities.]
      k2: ["no", There is no session to revoke.]
      k3: ["no", A managed identity isn't a user.]
      k4: ["no", The script leaves managed identities alone on purpose.]
      k5: [part, "Azure refuses it within 10 minutes, or several hours for data access given on a management group. Microsoft Graph permissions stay, and K4 doesn't cover them. Delete those app role assignments by hand. A token already taken can keep them until it expires."]
      k6: [part, Azure refuses it in that subscription. Roles in other subscriptions remain.]
      k7: [part, "Replay from outside is refused. Use from inside your network isn't."]
      k8: [part, "Changes are refused. Reads and deletes still work if the role is there."]
      k9: ["no", It belongs to your own tenant.]
  - id: sas
    t: Storage key or SAS token
    s: Works without any sign-in
    icon: db
    v:
      k1: ["no", A key isn't a sign-in.]
      k2: ["no", A key isn't a sign-in.]
      k3: ["no", A key isn't a sign-in.]
      k4: ["no", A key isn't a sign-in.]
      k5: [part, "Ends SAS links that a workload identity signed with its own sign-in (user delegation), after a delay. Keys, and links signed with a key, need no role."]
      k6: [new, "The lock stops anyone listing keys again. Copies already taken still work."]
      k7: [part, "Refused from outside. To finish the job, rotate the keys and revoke the user delegation keys."]
      k8: [part, Writes stop. Reads still work.]
      k9: ["no", A key isn't a sign-in.]
  - id: cp
    t: Secret copied from Key Vault
    s: Or from a file or an app setting
    icon: vault
    v:
      k1: ["no", Change it where it was issued.]
      k2: ["no", Change it where it was issued.]
      k3: ["no", Change it where it was issued.]
      k4: ["no", Change it where it was issued.]
      k5: ["no", Change it where it was issued.]
      k6: ["no", Change it where it was issued.]
      k7: ["no", Change it where it was issued.]
      k8: ["no", Change it where it was issued.]
      k9: ["no", Change it where it was issued.]
  - id: pub
    t: App Service publishing password
    s: Opens Kudu
    icon: gear
    v:
      k1: ["no", Kudu's basic sign-in skips Conditional Access.]
      k2: ["no", It isn't a user session.]
      k3: ["no", It belongs to the app and not to a person.]
      k4: ["no", It isn't an Entra ID app.]
      k5: ["no", It needs no role.]
      k6: [new, "The lock stops anyone downloading it again. A copy still works."]
      k7: [part, "The app stops. The script asks Azure to stop Kudu with it, but check that it did. If Kudu still runs, a copied password opens it. Reset the password right away."]
      k8: [part, "The app is disabled with the subscription, but it isn't confirmed that Kudu is. Reset the password before you cancel, because you can't afterwards."]
      k9: ["no", It isn't an Entra ID sign-in.]
  - id: kc
    t: Kubernetes admin kubeconfig
    s: A local cluster account
    icon: k8s
    v:
      k1: ["no", A local account doesn't use Entra ID.]
      k2: ["no", A local account doesn't use Entra ID.]
      k3: ["no", A local account doesn't use Entra ID.]
      k4: ["no", A local account doesn't use Entra ID.]
      k5: ["no", The certificate needs no Azure role.]
      k6: [new, Nobody can fetch a new one. A copy still works.]
      k7: [stop, The cluster is stopped. Rotate its certificates before you start it.]
      k8: [stop, The cluster stops with the subscription.]
      k9: ["no", A local account doesn't use Entra ID.]
  - id: sh
    t: Shell, tunnel or local account
    s: On a machine
    icon: terminal
    v:
      k1: ["no", The shell needs no sign-in.]
      k2: ["no", The shell needs no sign-in.]
      k3: ["no", Local accounts aren't in Entra ID.]
      k4: ["no", The shell needs no app.]
      k5: ["no", It loses Azure access but keeps the machine.]
      k6: [new, "No new Run Commands. A shell that is open stays open."]
      k7: [stop, The machine is off. Memory is lost.]
      k8: [stop, The machine is deallocated. Memory is lost.]
      k9: ["no", The shell needs no sign-in.]
  - id: dbl
    t: Database login
    s: From a connection string
    icon: db
    v:
      k1: ["no", A database password isn't an Entra ID sign-in.]
      k2: ["no", A database password isn't an Entra ID sign-in.]
      k3: ["no", A database password isn't an Entra ID sign-in.]
      k4: ["no", A database password isn't an Entra ID sign-in.]
      k5: ["no", It needs no Azure role.]
      k6: ["no", The lock covers the control plane and not the data.]
      k7: [part, Refused from outside. Sessions from inside stay open.]
      k8: [part, The service is disabled with the subscription. Reset the password before you turn it back on.]
      k9: ["no", A database password isn't an Entra ID sign-in.]
  - id: ten
    t: Access from another tenant
    s: Guest, partner or delegated admin
    icon: building
    v:
      k1: [stop, Guests and partner admins are users too. Refused at the next sign-in.]
      k2: ["no", The call does nothing for external users.]
      k3: [part, Guests are switched off. Partner admins have no account to disable.]
      k4: ["no", Unless they come through a vendor app.]
      k5: ["no", They are people.]
      k6: [part, Direct roles are gone. Azure Lighthouse delegations need K9.]
      k7: ["no", They use the control plane.]
      k8: ["no", They still reach the tenant.]
      k9: [stop, This is the switch for it.]
```

## Compare them

:::killtable cloud
:::

## Before you pull one

Start with the [checks that hold for every switch](#/kill/before-you-pull-one). For the cloud, add these:

- [ ] Two [emergency access accounts](#/prepare) signed in successfully in the last hour, and both are excluded from the switch.
- [ ] Your own responder account is on the exclusion list, by object ID.
- [ ] The state export is finished and stored outside the tenant.
- [ ] You know where your logs live. If the Sentinel workspace sits in a subscription you're about to freeze or cancel, take that subscription last or leave it out.
- [ ] If accounts come from Active Directory, you know who will [cut the link](#/d7). Otherwise the domain can bring back what you switched off.

## Which combination fits

| What you see | Pull | Why |
| --- | --- | --- |
| You can name every user, app or resource, and there are many | [Bulk containment from a list](#/lists), not a switch | It contains exactly those, and everyone else keeps working |
| Accounts keep getting taken over, and you can't tell which | [K1](#/k1), then [K2](#/k2) | The block refuses new tokens. Revocation ends the sessions the block doesn't reach |
| Accounts are at risk, but the business has to keep running | The [emergency Conditional Access policies](#/policies), then [K2](#/k2) | They close the ways in that attackers like best, and most people keep working |
| No Conditional Access licence, or its policies can't be trusted | [K3](#/k3), then [K2](#/k2) | Disabling works in any tenant |
| An application is acting for the attacker, and you can't name it | [K4](#/k4) | It covers vendor apps, which app policies in Conditional Access don't |
| Stolen managed identity tokens, or many service principals | [K5](#/k5) and the data part of [K7](#/k7) | Only role removal and closed networks touch those tokens |
| New roles, rules and resources keep appearing | [K6](#/k6) | It takes write access away from everyone at once |
| Resources are being deleted right now | [Scenario 17, steps 1 and 2](#/s17/evict), then [K6](#/k6) | A delete lock takes seconds |
| Web shells or tunnels on more machines than you can clean | [K7](#/k7) | Stopped machines can't be used |
| One subscription is lost, and the business can live without it | [K5](#/k5), [K7](#/k7), then [K8](#/k8) | Cancelling first would take away your own ability to rotate and close |
| The attacker has read a key vault | [Compromised key vault](#/vault), not a switch | A closed vault doesn't take back a copy |
| The access came through a partner or guest | [K9](#/k9) | Your session revocation doesn't reach users from other tenants[^revoke-api] |
| The attacker holds Global Administrator or root access | [K10](#/k10) | Anything smaller can be undone by them |

## Undo in the opposite order

Bring services back from the bottom up: locks, then policies, then networks, then roles, then apps, then users. At each stage run the [after-the-cut hunt](#/prove) for an hour before you open the next one. If something the attacker used comes back to life, close that stage again and find out why.
