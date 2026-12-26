---
id: gcp-works
path: /google-cloud
title: "Google Cloud: how containment works"
nav: How containment works
group: Stop the attacker
env: gcp
slot: works
desc: Why a stolen token can't be taken back, how switching off the account stops it anyway, and which cut reaches which credential.
---

Google Cloud hands out tokens that work from anywhere for about an hour, and Google has no way to take one back from a service account.[^gcp-creds] But a token is only as good as the account behind it, and the account can be switched off. This page explains what that ends, and what it leaves alone. Codes such as [G1](#/g1) are the [kill switches for Google Cloud](#/gcp).

```scene
id: gcp-works
nodes:
  actor: {x: 96, y: 190, icon: actor, t: Attacker, s: Any network}
  sa: {x: 352, y: 70, icon: key, t: Service account, s: "Key in a file"}
  strong: {x: 608, y: 70, icon: crown, t: Stronger account, s: "Found on the way"}
  above: {x: 864, y: 70, icon: building, t: Folder and organization, s: "Roles reach down"}
  vm: {x: 352, y: 310, icon: vm, t: Machine they started, s: In your network}
  data: {x: 864, y: 310, icon: db, t: "Buckets, secrets, databases", s: In your project}
steps:
  - {path: [actor, sa], t: Sign in with a leaked key, d: "The key is a file. It buys a new token whenever it's asked, from any network.", log: {s: Cloud Audit Logs, v: "serviceAccountKeyName | 198.51.100.24"}, gain: [key, tok]}
  - {path: [actor, sa, strong], t: Act as a stronger account, d: "If the first account may make tokens for another one, it takes that one's rights too.", log: {s: "Cloud Audit Logs, if data access logs are on", v: GenerateAccessToken}, gain: [tok2]}
  - {path: [actor, strong, data], t: Read what it opens, d: "Secrets and buckets. By default no log shows these reads.", log: {s: "Cloud Audit Logs, if data access logs are on", v: AccessSecretVersion}, gain: [sec]}
  - {path: [actor, sa, vm], t: Start a machine, d: "It gives them a shell inside the network, and a place to ask for more tokens.", log: {s: Cloud Audit Logs, v: "compute.instances.insert"}, gain: [shell]}
loot:
  key: {t: "Key file, valid until switched off"}
  tok: {t: "Token of the first account, 1 h"}
  tok2: {t: "Token of the stronger account, 1 h"}
  sec: {t: "Secrets, valid until changed"}
  shell: {t: Shell on a machine}
cuts:
  - {at: [actor, sa], pos: 0.5, t: Switch off the account and its keys, d: "While the account is off, its tokens are refused and its key buys no new ones.", time: Minutes, kill: [key, tok]}
  - {at: [actor, strong], pos: 0.6, t: Switch off every account it became, d: "The second token has a life of its own. It needs its own cut.", time: Minutes, kill: [tok2]}
  - {at: [strong, above], t: Take the roles away above the project, d: "A role given on a folder or the organization comes back into the project, whatever you remove inside it.", time: 2 to 7 min or more}
  - {at: [actor, vm], pos: 0.6, t: Isolate and suspend the machine, d: "Closes the network, freezes open connections and stops it asking for tokens.", time: 3 minutes each, kill: [shell]}
  - {at: [strong, data], t: Change the secrets, d: "Once nobody can read the new ones any more.", time: Hours, kill: [sec]}
```

> [!NOTE]
> Nobody has published an ARTEX attack in Google Cloud yet. Other attackers have been seen there, and [what they go after](#/gcp-surface) says what is known from where. How the cuts work doesn't depend on who holds the token.

## Two switches that reach a token

A token says who somebody is. On every request, Google looks up whether that account is on, and what it may do. That gives you two switches:

| Switch | What happens to a token they already have | How long it takes |
| --- | --- | --- |
| Turn the service account off, [G1](#/g1) | Refused everywhere, in every project | At once, says Google[^gcp-keys]. [Check it yourself](#/gcp-prove) |
| Take the roles away, [G2](#/g2) | Still valid, and opens nothing where the role is gone | Usually 2 minutes, sometimes 7 or longer[^gcp-prop] |

Use the first for a service account. Use both when the attacker owns the project.

**Switching off the key is not one of them.** A token that was bought with the key goes on working until it runs out.[^gcp-keys]

## Cut a person in three places

A person signs in to Google, and not to your project. Suspending the person, changing the password or signing them out ends the next sign-in. It doesn't end an access token that the attacker already has.[^gcp-creds] So for a person you do three things, and [G1](#/g1/person) lists them: take the roles away, suspend the person, and remove two entries from their connected apps: **Google Cloud CLI**, and **Google Auth Library**, which is the saved sign-in for programs.[^gcp-creds]

## Roles come from above

A project sits in a folder or directly in an organization. A role that was given up there works in every project below, and you can't take it away from inside the project. So the best cut in the wrong place does nothing.

| Where the role was given | What it opens | Where you take it away |
| --- | --- | --- |
| Organization or folder | Every project below | There, with an account that may change it. See [G2](#/g2/above) |
| Project | Everything in the project | [G2](#/g2/one) |
| One bucket, secret or service account | Only that | On the thing itself. [G4](#/g4) covers data |
| Nowhere, because no role is needed | Standard API keys and public buckets | [G5](#/g5) and [G4](#/g4) |

An organization can also have **deny policies**, which win over every role.[^gcp-deny] They only cover some permissions and need the Deny Admin role on the organization, so set one up on a quiet day or leave it.

## Five rules for Google Cloud

1. **Switch off the account, not only the key.** The token doesn't need the key any more.
2. **Leave it off for an hour.** A stolen token works again if you turn the account on before it has run out.[^gcp-creds] If your organization allows longer tokens, wait up to 12 hours.
3. **Look above the project first.** Otherwise the attacker keeps a role that you never see in the project's own list.
4. **Follow the accounts it became.** Making tokens for another account isn't logged by default, so ask who was *allowed* to do it, and not only who did.
5. **Suspend their machines, and don't delete them.** Suspending keeps the memory, for up to 60 days.[^gcp-suspend] Google's page doesn't give a way to read it while the machine is suspended. If you need the memory and can wait, capture it first.

## What a cut doesn't reach

- **API keys.** A standard key belongs to the project and needs no account. A key that is bound to a service account works as that account.[^gcp-r-apikeys] [G5](#/g5) deletes both kinds.
- **Public data and signed links.** Neither asks who you are. [What ends a stolen key or token](#/gcp-tokens) covers both.
- **Google Workspace.** Mail and Drive have their own administrators. Suspending a person there stops new sign-ins. A token that somebody already has can go on working in Google Cloud,[^gcp-creds] so take the roles away too.
- **Other clouds.** If the same attacker is in Azure, AWS or your own network, use the tabs at the top.

## Where to go now

:::startbox gcp
:::

New to this attacker? [All attacks, step by step](#/scenarios) shows each one from the first request to the last, and [attacks by Google Cloud product](#/gcp-products) lists every way in.

> [!IMPORTANT]
> The scripts for Google Cloud ran against a simulated Google Cloud, and never in a real project. [This list](#/gcp/what-only-a-real-project-can-show) says what that leaves open. Try them on a project that doesn't matter first.
