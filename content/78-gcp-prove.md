---
id: gcp-prove
path: /google-cloud/prove-containment
title: "Google Cloud: verify containment, and check that they're really out"
nav: Verify containment
also: "Check that they're really out"
group: Check and recover
env: gcp
slot: prove
desc: Try an old token again, look for whatever got through, and sign off against a list.
---

A script that ended without an error isn't proof. A stolen token that is refused is. You can't use the attacker's copy, so you take one of your own before the cut and watch it die.

## 1. Try an old token again

Save a token of the account that you're about to cut. Use a test account with the same roles if you can't get one.

#### [An account that you may act as](#tab/account)

```bash risk=readonly title="Before the cut: save a token of the account"
(umask 077; gcloud auth print-access-token --impersonate-service-account={{GCP_ACCOUNT}} > canary.token)
```

You need the role Service Account Token Creator on that account.

#### [The account of a machine](#tab/machine)

```bash risk=readonly title="On the machine, before the cut: save the token it hands out"
(umask 077; curl -s -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token | grep -o '"access_token":"[^"]*' | cut -d'"' -f4 > canary.token)
```

Copy the file to the computer that you respond from, and delete it on the machine. The metadata server often gives out a token that it already had, so it can have less than an hour left.

---

Then start this in a second window. The address in `TRY` has to be one that the token may read today.

```bash risk=readonly title="Try the old token every 30 seconds, and say when it dies" file=gcp-replay.sh
```

It tries once before you cut, and stops if the token is refused already. It asks Google how long the token has, and stops two minutes before the end. After that, Google refuses the token for its age, and that proves nothing about your cut.

It can run for almost an hour. Cloud Shell ends a session after 40 minutes without input,[^gcp-r-shell] and we don't know whether the lines that the script prints count. So press Enter in that window now and then.

| Answer | What it means |
| --- | --- |
| 401 | The token itself is refused. That is [G1](#/g1) |
| 403 | The token is fine, and the account may not do this any more. That is [G2](#/g2) |

Write down the time of the last answer that was allowed. That is your real containment time. A change of roles can take 7 minutes or longer,[^gcp-prop] so *refused* counts when it has stayed that way.

> [!TIP]
> A token that is refused in one project can still work in another. Put an address of the second project in `TRY` if the account had roles there.

## 2. Look for anything that got through

Set [the time of your cut](#params), and wait until it's at least 15 minutes ago.

{{query:gcp-after}}

| Column | What it means |
| --- | --- |
| `Worked` | Google did what was asked. `LastWorked` has the time of the last one. If that is more than 10 minutes after the cut, and you can't explain the row, the cut isn't complete |
| `Refused` | Google said that the caller wasn't allowed, or wasn't signed in |
| `FailedNotRefused` | Every other error |

`FailedNotRefused` stays open until you have looked at it: the call failed for another reason, such as a name that doesn't exist, so it doesn't show that the attacker is out.

If data access logs were off, this shows changes only. Reads would be missing, and an empty answer isn't good news.

## 3. Trace it once more

Run [the trace](#/g1/trace) again for every account. Compare it with the first one:

| The new trace shows | It means |
| --- | --- |
| Only refused calls since the cut | The cut holds, and they're still trying |
| Nothing since the cut | They stopped, or moved to an account that you don't know. After [G1](#/g1) an empty list proves little: Google's overview of the audit logs doesn't say whether calls with a refused token are written down[^gcp-r-audit] |
| An account in **Service accounts it acted as** that wasn't there before | Cut it with [G1](#/g1), and start this page again |
| Something new in **What it changed** | They were faster than the cut. Take it away |

## 4. Compare the settings

Run [the copy](#/gcp-prepare/save-the-state-before-you-change-it) again and lay the two folders side by side. Every difference has to be a cut of yours.

```bash risk=readonly title="What changed between the two copies?"
diff -rq gcp-state-BEFORE gcp-state-AFTER
```

Look first at `roles.json`, at `roles-from-above.json`, and at the files that begin with `keys-` and `own-role-`. A machine's file changes by itself now and then.

## 5. Watch for somebody undoing it

For as long as the hold lasts, run each cut that you made as a practice run every hour. It shows the state of today. An account that is on again, or a role that is back, means that somebody has rights you missed, often from above. Then run the [full lockdown](#/g6).

## Exit criteria

Don't say "contained" until every line is true. Print the list and have two people sign it.

- [ ] The old token was refused while it still had time left, and stayed refused.
- [ ] [G2](#/g2/look) as a practice run shows no member that you can't explain, in the project and above it.
- [ ] The hunt in step 2 shows nothing that worked more than 10 minutes after the cut, apart from calls that you can explain, and you have looked at every row where `FailedNotRefused` isn't 0.
- [ ] Every account that the trace found is off, and has been off for [its whole hold](#/gcp-tokens/work-out-your-hold).
- [ ] No API key and no HMAC key is left that nobody owns. `storage-keys.json` has the HMAC keys of service accounts, and [people have some of their own](#/gcp-tokens/keys-that-are-easy-to-forget).
- [ ] No service account gives an outsider the right to act as it. The files that begin with `roles-on-` show who may.
- [ ] Every SSH key in the metadata has an owner. `project.json` holds those for all machines, and `machines.json` those for one.
- [ ] Every secret that they could read is on the list for changing, with an owner.
- [ ] You did all of this in every project that the account had a role in.
- [ ] The way in is closed. A key that leaked from a repository leaks again until it's gone from there.

After that, [recover](#/recover) in the same order as in any other cloud: administrators first, then the systems that deploy, then everything else.

Before you tell anybody, read [what to say to whom](#/prove/what-to-tell-people).
