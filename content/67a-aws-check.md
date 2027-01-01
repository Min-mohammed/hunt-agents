---
id: aws-check
path: /aws/first-check
title: "Was ARTEX here? A first check for AWS"
nav: "First check: was ARTEX here?"
group: Find the attacker
env: aws
slot: check
checked: 2026-12-31
desc: One script that looks for its name, new keys, new rights and logging that was switched off. A few minutes, nothing to fill in, and nothing changes.
---

You don't need a suspect for this, and no security product. The script reads the list of changes that every AWS account keeps for 90 days, and looks for the name of ARTEX and for doors that somebody opened lately.

You need an account that may look at everything. The rights that AWS calls `SecurityAudit` and `ViewOnlyAccess` are enough.

> [!TIP]
> **Never done this before?** [How to run a script](#/aws-how) starts at the sign-in. There is nothing to fill in here. Copy it, paste it, press Enter.

```bash risk=readonly title="Was ARTEX in this AWS account?" file=aws-first-check.sh
```

It takes a few minutes, because AWS answers only two questions a second. **You have several accounts?** Run it in each one.

## What the answer means

The script prints five lists. The first is about the name. In the other four, your own work shows up too, so go through them with somebody who knows the account.

| You see | What it means | Do this |
| --- | --- | --- |
| `FOUND` with the name of a **user, a key or a machine** | Somebody made it in your account | [The first 15 minutes](#/aws-first15) |
| `FOUND` with `GetCallerIdentity` | Somebody has a key of yours and asked AWS whose it is. That is how an attack starts | [Switch the key off](#/a1/cut) |
| A new user, key or role in list 2 that **nobody can explain** | A way back in, with ARTEX or without | [The first 15 minutes](#/aws-first15) |
| Something in list 4 | Logging was switched off. Attackers do that, and people who tidy up do too | Ask the person it names, by phone |
| `NOT READ` at the end | Part of the answer is missing | Sign in with more rights, and run it again |
| **Nothing** in list 1 | A good sign, and no proof | Read lists 2 to 5, then [run the hunts](#/hunts) |

AWS says it plainly: these names are strong signs when you find them, but not finding them proves nothing, because every one can be changed.[^aws-artex] The list also doesn't hold everything. It has changes and sign-ins, but not who opened which file in S3.

**Next**, if you found something: write down the user, key or role that it names. The [first 15 minutes](#/aws-first15) start with exactly that. After the cut, go to [Remove ARTEX](#/remove).

> [!NOTE]
> The script was tested with AWS's own command line against a simulated AWS with planted traces: names, new keys, rights that were missing, and logs in several regions. It hasn't run in a real account. It asks and never changes, and its label says so.
