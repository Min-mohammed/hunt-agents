---
id: other
path: /kill-switches/other
title: Other kill switches
nav: Kill switches
also: All other switches
group: "Other kill switches"
desc: Five switches for what stands beside the cloud and your domain. Remote access, single machines, web sites, backups and hypervisors, and pipelines.
---

Not everything signs in with Entra ID or Active Directory. These switches work on the thing itself, so they still hold when the attacker owns the accounts. For the accounts, use the [cloud](#/cloud) and [on-premises](#/onprem) switches.

:::switches other
:::

:::board other
:::

> [!IMPORTANT]
> None of these takes back a password, a key or a file that was already copied. They stop what the attacker does next.

## What each switch stops

Select the things the attacker holds. The column totals show how many each switch stops in full, and below that how many it stops partly. Select a cell to see why.

```matrix for=other
cols: [x1, x2, x3, x4, x5]
rows:
  - id: vpn
    t: VPN account or session
    s: Inside your network from anywhere
    icon: tunnel
    v:
      x1: [stop, "The door is closed for everybody, and open sessions are ended."]
      x2: ["no", The session belongs to their own computer. You can't isolate that one.]
      x3: ["no", It isn't a web site.]
      x4: [part, It no longer reaches the backup system and the hypervisors.]
      x5: ["no", It isn't a build system.]
  - id: rmm
    t: Remote management tool (RMM)
    s: Runs commands on every machine it manages
    icon: gear
    v:
      x1: [stop, "Its console is off, and its address is blocked at the edge."]
      x2: [part, Isolated machines no longer listen to it. All the others do.]
      x3: ["no", It isn't a web site.]
      x4: [part, It is removed from the backup system and the hypervisors.]
      x5: ["no", It isn't a build system.]
  - id: prog
    t: Shell, beacon or tunnel
    s: "A program that runs on one machine"
    icon: terminal
    v:
      x1: [part, "With the road out closed it can't hear its owner. It keeps running, and may act on its own."]
      x2: [stop, "It keeps running but reaches nothing, and nobody reaches it."]
      x3: [part, "Only what runs inside the site. A program that the site started keeps running, so stop it as well."]
      x4: ["no", Other machines aren't touched.]
      x5: ["no", Other machines aren't touched.]
  - id: worm
    t: Worm
    s: Spreads by itself from machine to machine
    icon: branch
    v:
      x1: ["no", It needs nobody from outside.]
      x2: [part, "Only the machines you isolate. If it moves faster than you do, pull D9 as well."]
      x3: [part, "If it spreads through a web site, the stopped sites can't catch it."]
      x4: [part, It no longer reaches the backup system and the hypervisors.]
      x5: ["no", It doesn't need a pipeline.]
  - id: site
    t: Web shell or web app flaw
    s: The site runs their commands
    icon: web
    v:
      x1: ["no", The site stays open to the internet.]
      x2: [stop, "The server is cut off, and the site with it."]
      x3: [stop, "The site doesn't answer anymore, also after a restart."]
      x4: ["no", Other machines aren't touched.]
      x5: ["no", "The site keeps running. No new version reaches it."]
  - id: hyp
    t: Hypervisor or its management server
    s: Every virtual machine at once
    icon: server
    v:
      x1: [part, Only if they come in from outside.]
      x2: ["no", "Don't isolate a hypervisor host. That cuts off every machine on it."]
      x3: ["no", It isn't a web site of yours.]
      x4: [part, "Its console listens only to you, and the old accounts are out. A Hyper-V host still obeys the policies of the domain until it leaves the domain."]
      x5: ["no", It isn't a build system.]
  - id: bak
    t: Backup console
    s: "Read, restore or delete everything"
    icon: db
    v:
      x1: [part, Only if they come in from outside.]
      x2: ["no", "Isolating it stops the backups too. Use X4, which keeps the copies safe first."]
      x3: ["no", It isn't a web site of yours.]
      x4: [stop, "Its console listens only to you, and the copies can't be deleted."]
      x5: ["no", It isn't a build system.]
  - id: repo
    t: Source code access
    s: "Developer token, SSH key or app"
    icon: file
    v:
      x1: ["no", Code usually lives at a provider on the internet.]
      x2: ["no", The token works from any computer.]
      x3: ["no", It isn't a web site of yours.]
      x4: ["no", Other systems aren't touched.]
      x5: [part, "Sign-in is blocked and people's tokens are revoked. Installed apps and deploy keys you have to remove by hand."]
  - id: runner
    t: CI/CD runner
    s: Holds the keys to production
    icon: box
    v:
      x1: [part, "With the road out closed it no longer fetches jobs, if it runs in your network."]
      x2: [stop, "It keeps its keys, but can't use them anywhere."]
      x3: ["no", It isn't a web site.]
      x4: ["no", Other machines aren't touched.]
      x5: [part, "No new jobs reach it. Keys that are stored on it still work until you change them."]
  - id: pw
    t: "Copied passwords, keys and secrets"
    s: Used from anywhere
    icon: key
    v:
      x1: [part, They no longer open the VPN.]
      x2: ["no", They work from any other machine.]
      x3: ["no", They work somewhere else.]
      x4: [part, "Only the ones for the backup system and the hypervisors, because you change those."]
      x5: [part, "Only tokens for code. Secrets that a pipeline could read are still live."]
```

## Compare them

:::killtable other
:::

## Before you pull one

Start with the [checks that hold for every switch](#/kill/before-you-pull-one). Then add these:

- [ ] You aren't working through the door that you're about to close. If you're outside, get somebody into the building first.
- [ ] You know who can reach the firewall, the hypervisor and the backup system when the domain is off, and with which local account.
- [ ] Phone numbers of the suppliers for remote support, firewall and backup are on paper.
