---
id: gcp-first15
path: /google-cloud/first-15-minutes
title: "Google Cloud: the first 15 minutes"
nav: The first 15 minutes
group: Stop the attacker
env: gcp
slot: first15
desc: Start from the one thing you know, cut in the right order, and know when to stop looking and take every role away.
---

Work from a clean computer, with an account that the attacker never touched. Talk to each other somewhere outside your Google Workspace if they may read mail or chat there.

1. **Find the one thing you know in the table below.** The row says which cut comes first.
2. **Follow it.** One account can act as another, so there is often more than one to cut.
3. **Cut all of it within the same few minutes.**
4. **Check that they're really out.** Only then change passwords and keys.

> [!IMPORTANT]
> **Does the attacker own the project, or do new members keep appearing?** Skip this page and [take every role away](#/g2/all). For everything at once, use the [full lockdown](#/g6).

> [!TIP]
> **Never done this before?** [How to run a script](#/gcp-how) starts at the sign-in. Every script also has a line above it, **Where to run it**, that opens the steps.

## Start from what you know

| What you have | Run this first | Then |
| --- | --- | --- |
| A leaked key file | [G1](#/g1/cut) for the address in the field `client_email` | [Trace it](#/g1/trace), and cut every account in the answer |
| A service account that does strange things | [G1](#/g1/cut) | [Trace it](#/g1/trace), and find out where the token came from |
| A person's account | [The three steps for people](#/g1/person) | [Trace it](#/g1/trace) for what the person's account changed |
| A member you don't know in the list of roles | [G2](#/g2/one) for that member | [Look above the project](#/g2/above) |
| A machine you don't know | [G3](#/g3/isolate) | Look up who started it, and cut that account |
| A web server of yours that was hacked | [G3](#/g3/freeze), then [G1](#/g1/cut) for its service account | Fix the flaw before it gets an account again |
| A public bucket | [G4](#/g4/buckets) | Treat everything in it as read. Public reads are in no audit log[^gcp-r-storage-log] |
| A secret that was read | [G4](#/g4/secrets) | [Change it](#/g4/rotate) where it is used |
| A bill for Gemini, or a leaked API key | [G5](#/g5/cut) | [G1](#/g1) if the calls came from a service account |
| Only an alert, or only a worry | [The first check](#/gcp-check), one script with nothing to fill in. Then [the hunts](#/hunts) | The row above that fits what they find |

## The order that works

| Move | What you do | Why it sits here |
| --- | --- | --- |
| 1. Copy the settings | [Save the state](#/gcp-prepare/save-the-state-before-you-change-it), while someone else starts move 2 | It shows later what they changed. Don't wait for it |
| 2. Cut the first account | [G1](#/g1/cut), or [the three steps](#/g1/person) for a person | It's the one thing you're sure of |
| 3. Look above | [G2](#/g2/look) as a practice run, and read the lines **FROM ABOVE** | A role from the organization makes every cut below it useless |
| 4. Follow it | [The trace](#/g1/trace), then G1 for each account it became | Those tokens live on after move 2 |
| 5. Close what needs no account | [G5](#/g5/cut) for API keys, [G4](#/g4/buckets) for public buckets | No cut before this one touches them |
| 6. Isolate machines | [G3](#/g3/isolate) with `AFTER=suspend`, theirs first | A shell doesn't care about roles |
| 7. Check, then change secrets | [Check that they're really out](#/gcp-prove) | New values are safe only when nobody can read them |

Moves 2 to 6 belong in the same few minutes.

## When to stop looking and take every role

Use [G2 for everyone](#/g2/all) when one of these is true:

- They held Owner on the project, or could change its roles.
- A member, a key or a service account appears that nobody on your side made, after your cut.
- Data access logs were off, so you can't tell which accounts they became, and too many could be reached.
- Data is leaving and you can't name the account.
- You've cut twice and they came back twice.

Your applications lose their roles as well. Ask the business owner early, because the answer takes longer than the script.

## Things that look like containment but aren't

| Action | What it leaves working | Do this instead |
| --- | --- | --- |
| Switch off or delete the key | Tokens that were bought with it, for up to an hour,[^gcp-keys] or longer if your organization allows it[^gcp-creds] | [G1](#/g1), which switches the account off |
| Reset a person's password | Access tokens they already have[^gcp-creds] | [The three steps](#/g1/person) |
| Suspend a person, and nothing else | The same[^gcp-creds] | [The three steps](#/g1/person). They also take the roles away and remove two apps, **Google Cloud CLI** and **Google Auth Library** |
| Take the role away in the project | The same role, if it was given higher up | [G2](#/g2/above) |
| Turn the account back on after ten minutes | Stolen tokens work again[^gcp-creds] | Wait an hour |
| Delete the service account | It ends the tokens too, but you have only 30 days to bring it back. One with the same name is a different account[^gcp-r-sadelete] | [G1](#/g1), and delete at the end |
| Put a firewall rule in front of a machine | Open connections, and its road to new tokens[^gcp-fw] | [G3](#/g3) with `AFTER=suspend` |
| Close a bucket to the public | Signed links, and members with a role | [G4](#/g4). For the links, replace the key that signed them, or move the objects |

## Call for help, and tell management

[The first 15 minutes for Microsoft's cloud](#/first15/call-for-help-early) has numbers to call and a [text for management](#/first15/tell-management-now-not-later) that work here too. For Google Cloud itself, open a support case with the highest priority your plan has, and say that the project is compromised.
