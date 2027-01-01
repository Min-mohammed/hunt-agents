---
id: gcp
path: /kill-switches/google-cloud
title: Google Cloud kill switches
nav: Kill switches
also: All Google Cloud switches
group: "Google Cloud kill switches"
desc: Five switches for a Google Cloud project, built on what ARTEX does in the other clouds, and one page that runs them in order.
---

These act on Google Cloud projects. For Azure and Entra ID there are [other switches](#/cloud), and [others again for AWS](#/aws).

:::switches gcp
:::

:::board gcp
:::

> [!IMPORTANT]
> **Nobody has published an ARTEX attack in Google Cloud.** We read the reports by Google, Amazon, the FBI, Wiz, Datadog, Arctic Wolf and Check Point up to 26 December 2026, and none describes one. What follows takes what the agent does in AWS and Azure, and shows the same move in Google Cloud. It's preparation, and not a description of an attack.

> [!IMPORTANT]
> These scripts were tested with Google's own command line against a simulated Google Cloud that refuses any request Google's API description doesn't allow. They have not been run in a real project. Every script only looks until you change `RUN`. Try it on a project that doesn't matter first.

## The same moves in Google Cloud

| What ARTEX does elsewhere | What that would be here | Cut it with |
| --- | --- | --- |
| Starts from a leaked long-lived key[^aws-artex] | A downloaded service account key | [G1](#/g1) |
| Takes a machine's credentials through its metadata service[^aws-artex][^fbi] | A token for the machine's service account. It lasts an hour and works from anywhere | [G1](#/g1), [G3](#/g3) |
| Tries to start machines with stronger roles than its own[^gtig] | Starting a machine as another service account, or making a token or a key for one | [G1](#/g1), [G2](#/g2) |
| Makes sure that it can come back[^aws-artex] | A role for an outside address, or a new key | [G2](#/g2) |
| Starts small machines as jump hosts, and others that mount copies of your disks[^gtig] | The same | [G3](#/g3) |
| Reads buckets and searches logs[^dd-artex]. Its fork AntiFox[^antifox-fork] also read a secret[^arctic] | Secret Manager, Cloud Storage and Cloud Logging | [G4](#/g4), [G2](#/g2) |
| Runs on stolen AI keys[^aws-ti-artex] | An API key that opens Gemini | [G5](#/g5) |

## What each switch stops

Select the things the attacker holds. Select a cell to see why.

```matrix for=gcp
cols: [g1, g2, g3, g4, g5]
rows:
  - id: sak
    t: Service account key
    s: A downloaded file
    icon: key
    v:
      g1: [stop, "The account and its keys are off."]
      g2: [part, "It still signs in. Its roles on the project are gone. Roles on single buckets, secrets or accounts stay."]
      g3: ["no", The key works from anywhere.]
      g4: [part, "Secrets are off. Buckets still open for an account that has rights to them."]
      g5: ["no", It isn't an API key.]
  - id: sat
    t: Service account token
    s: "Already issued, lasts about an hour"
    icon: tag
    v:
      g1: [stop, "Refused while the account is off. Leave it off for an hour."]
      g2: [part, "Its roles on the project are gone. Roles on single buckets, secrets or accounts stay."]
      g3: [new, "Suspend or stop the machine and it can't ask for another. The one it has still works."]
      g4: [part, Secrets are off.]
      g5: ["no", It isn't an API key.]
  - id: usr
    t: User sign-in
    s: "From a browser or the gcloud tool"
    icon: user
    v:
      g1: ["no", A person isn't a service account.]
      g2: [part, "Their roles on the project are gone. Roles on single buckets, secrets or accounts stay. Suspend the person as well."]
      g3: ["no", They don't need a machine.]
      g4: [part, Secrets are off.]
      g5: ["no", It isn't an API key.]
  - id: own
    t: Project Owner role
    s: Can undo what you do inside it
    icon: crown
    v:
      g1: ["no", They can turn the account on again.]
      g2: [stop, "Their role is gone, unless it comes from a folder or the organization."]
      g3: ["no", They can open the network again.]
      g4: [part, They can open it again.]
      g5: [part, They can make a new key.]
  - id: sh
    t: Shell or jump host
    s: On a machine in your network
    icon: terminal
    v:
      g1: [part, "It loses its access to Google Cloud and keeps the machine."]
      g2: [part, "It loses its access to the project and keeps the machine."]
      g3: [stop, "No new connections through your network. Suspend the machine to end the open ones as well, and to close the serial console and name lookups."]
      g4: ["no", The shell isn't in a bucket.]
      g5: ["no", The shell isn't an API key.]
  - id: pub
    t: Public Cloud Storage bucket
    s: Data that anyone can read
    icon: db
    v:
      g1: ["no", Nobody needs an account for it.]
      g2: [part, "Public roles on the project go. Those on a bucket stay."]
      g3: ["no", It isn't on a machine.]
      g4: [stop, "Refused to the public. Copies already downloaded are gone."]
      g5: ["no", Nobody needs a key for it.]
  - id: sec
    t: Secret that was read
    s: Database password or similar
    icon: vault
    v:
      g1: ["no", Change it where it's used.]
      g2: ["no", Change it where it's used.]
      g3: ["no", Change it where it's used.]
      g4: [new, "Nobody can read it again. The copy still works."]
      g5: ["no", Change it where it's used.]
  - id: api
    t: API key
    s: "Often starts with AIza. Opens Gemini, Maps and others"
    icon: brain
    v:
      g1: ["no", "An ordinary key belongs to the project. A newer kind acts as a service account. Google doesn't say whether this stops it, so delete the key too."]
      g2: ["no", "An ordinary key needs no role. For one that acts as a service account, don't count on this. Delete the key."]
      g3: ["no", The key works from anywhere.]
      g4: ["no", It isn't stored in Secret Manager.]
      g5: [stop, "Deleted. Allow half an hour."]
```

## Compare them

:::killtable gcp
:::

## Before you pull one

- [ ] Your own account is an owner of the project, given on the project itself and not only from above.
- [ ] You know who can change roles on the folder and the organization above the project. Those roles reach into it, and [G2](#/g2) can't take them away.
- [ ] You run the scripts in Google Cloud Shell, or on a computer with bash, `jq` and the gcloud tool.
- [ ] You keep the files that the scripts write. Undo reads them.

## What only a real project can show

A simulation follows the documentation. These points depend on your project, or the documentation doesn't settle them. Try them once in a project that doesn't matter, with `RUN=yes` and then `RUN=undo`.

| Script | What we can't be sure of | What it does about it |
| --- | --- | --- |
| [G2](#/g2) | Whether Google takes every role back in the undo. It refuses the whole list if one account no longer exists, or if an owner has to be invited | Leaves out accounts that Google marks as deleted, changes nothing when Google refuses, and says which file to correct |
| [G1](#/g1) | How many seconds or minutes a stolen token still works after the cut | Checks that the account is off. To see a token die, [save one before the cut and keep trying it](#/gcp-prove) |
| [G3](#/g3) | Firewall policies that are read before your project's rules | Nothing. Look at the policies of the folder, the organization and the network yourself |
| [G3](#/g3) | Whether Google copies the disks of a machine that is suspended. Its documentation doesn't say | Suspends first, because that ends open connections. If a copy fails, it names the disk, which stays on the machine |
| [G4](#/g4) | Organization rules that forbid the change or already enforce it | Names each bucket or secret that is still open |
| [Trace](#/g1/trace) | Reads of data. Without the role Private Logs Viewer, Google leaves those out and doesn't say so | Nothing. Check that you have that role |

## How long a cut takes

| What you change | When it works |
| --- | --- |
| Roles on a project | Usually 2 minutes, and it can take 7 or longer[^gcp-prop] |
| Members of a group | Several minutes, and it can take hours[^gcp-prop]. Take the role from the group instead |
| Public access to buckets | Up to 10 minutes[^gcp-pap] |
| Switching off a secret | Typically within minutes, but it may take a few hours[^gcp-secret-time] |
| API keys | One test found deleted keys working for up to 23 minutes[^gcp-apikey] |

Wait for that time, and then look:

{{query:gcp-after}}
