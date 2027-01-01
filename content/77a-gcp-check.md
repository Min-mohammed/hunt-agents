---
id: gcp-check
path: /google-cloud/first-check
title: "Was ARTEX here? A first check for Google Cloud"
nav: "First check: was ARTEX here?"
group: Find the attacker
env: gcp
slot: check
checked: 2026-12-31
desc: One script that looks for its name, new keys, new rights and logging that was changed. A few minutes, nothing to fill in, and nothing changes.
---

You don't need a suspect for this, and no security product. The script reads the list of changes that Google keeps for every project, and looks for the name of ARTEX and for doors that somebody opened lately.

No public report describes ARTEX in Google Cloud so far. The names come from attacks on other systems. The rest is what any attacker would do here.

You need an account that may look at your projects. The role is called **Viewer**, and Owner and Editor have it too.

> [!TIP]
> **Never done this before?** [How to run a script](#/gcp-how) starts at the sign-in. There is nothing to fill in here. Copy it, paste it, press Enter.

```bash risk=readonly title="Was ARTEX in these projects?" file=gcp-first-check.sh
```

It goes through every project that you can see, one after the other.

## What the answer means

The script prints five lists. The first is about the name. In the other four, your own work shows up too, so go through them with somebody who knows the projects.

| You see | What it means | Do this |
| --- | --- | --- |
| `FOUND` with the name of an **account, a key or a machine** | Somebody made it in your project | [The first 15 minutes](#/gcp-first15) |
| `FOUND` with something that was done **as** that name | A program with that name used one of your accounts | [Cut that account](#/gcp-first15) |
| A new account, key or right that **nobody can explain** | A way back in, with ARTEX or without | [The first 15 minutes](#/gcp-first15) |
| Something in list 4 | Logging was changed. Attackers do that, and people who tidy up do too | Ask the person it names, by phone |
| `NOT READ` at the end | Part of the answer is missing | Sign in with more rights, and run it again |
| **Nothing** in list 1 | A good sign, and no proof. Every name can be changed | Read lists 2 to 5, then [run the hunts](#/hunts) |

The list holds changes. Who only read something is in another log, which most projects have switched off.

**Next**, if you found something: write down the account that it names. The [first 15 minutes](#/gcp-first15) start with exactly that. After the cut, go to [Remove ARTEX](#/remove).

> [!NOTE]
> The script was tested with Google's own command line against a simulated Google Cloud with planted traces: names, new keys, rights that were missing, and several projects. It hasn't run in a real project. It asks and never changes, and its label says so.
