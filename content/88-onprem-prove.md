---
id: onprem-prove
path: /on-premises/prove-containment
title: "On-premises: verify containment, and check that they're really out"
nav: Verify containment
also: "Check that they're really out"
group: Check and recover
env: onprem
slot: prove
desc: Try an old password on every controller, try an old ticket, look for whatever got through, and sign off against a list.
---

A script that ended without an error isn't proof. An old password and an old ticket that are refused are. In a domain you have to ask every controller, because one that missed the change is enough to let them in.

## 1. Try an old password on every controller

Before the cut, pick a test account and put it on the same list as the real ones. Then start this on a member server or a clean workstation, and leave it running while you make the cut. It asks for the name and password of the test account.

```powershell risk=readonly title="Try one account on every controller, and say when each one refuses it" file=ad-replay.ps1
```

It tries NTLM on every controller, and stops if the account doesn't get in before the cut. It tries Kerberos once per round, because Windows chooses by itself which controller gives out the ticket.

| Answer | What it means |
| --- | --- |
| `refused, account is off` | The cut works on that controller |
| `STILL ALLOWED` on one controller only | The change hasn't arrived there. Look at that controller |
| `STILL ALLOWED` for NTLM after a new password | Normal for five minutes. NTLM still accepts the previous one[^ntlm-old] |
| `LOCKED OUT` | Too many wrong passwords. It proves nothing about your cut |
| `no answer` or `unclear` | That controller proved nothing. Find out why, and start again |

The end of the list shows when each way was open for the last time. The latest of them is when the password stopped working. Tickets can live on, so do step 2 before you write down when the attack was contained.

## 2. Try an old ticket

A password that is refused says nothing about tickets. On a test machine, before the cut, sign in as the test account and open a folder on a file server:

```powershell risk=readonly title="As the test account, before the cut: get two tickets"
Get-ChildItem '\\<file-server>\<share>' | Select-Object -First 3
klist
```

`klist` lists a ticket for `krbtgt` and one for `cifs/<file-server>`. Stay signed in, make the cut, and wait 20 minutes. Then try again in the same window:

| Try this | After [D1](#/d1) or [D2](#/d2) |
| --- | --- |
| A folder on a **second** server in the same domain | Refused. The old ticket buys nothing new[^kile-20] |
| The folder on the **first** server | Still opens, until the ticket for that server ends |

If the last row worries you, cut that server off until the ticket has run out, or change [its own password twice](#/d3/others). Ending the session isn't enough, because the ticket opens a new one.

This test says nothing about [D3](#/d3). Windows quietly asks for a new ticket when the key has changed. The proof for D3 is the same krbtgt version on every controller, in step 4, and no forged ticket in step 3.

## 3. Look for anything that got through

Set [the time of your cut](#params). Look for administrators who appear again, for forged tickets, and for somebody copying passwords.

{{query:ad-admin-added}}

{{query:forged-ticket}}

{{query:dcsync}}

If ticket logging was off, the second one can't find anything. An empty answer isn't good news then.

## 4. Ask every controller

- Run the [krbtgt script](#/d3/check) as it is. All controllers have to show the same version.
- Run [the list on D1](#/d1/list) again, with another file name. Only your own two accounts may still say `disable`.
- Run [the list of policies](#/d5/find) again. The newest one has to be yours.

## 5. Compare the settings

Run [the copy](#/onprem-prepare/save-the-state-before-you-change-it) again, and compare the two folders. A computer that changed its own password shows up under `users`, and that is normal. So is a `1` that appears in the column `AdminCount`: Windows writes it within an hour on every account that became an administrator, so check that this one should be. Every other line has to be a change of yours.

```powershell risk=readonly title="What changed between the two copies?"
$before = '.\ad-state-<before>'; $after = '.\ad-state-<after>'
function Read-State($File) { Import-Csv $File | Select-Object * -ExcludeProperty LastSignIn, Changed, whenChanged | ForEach-Object { $_.PSObject.Properties.Value -join ' | ' } }
foreach ($name in 'users', 'group-members', 'ticket-keys', 'rights-on-the-domain', 'policy-links', 'trusts', 'controllers') {
    $a = [Collections.Generic.HashSet[string]] @(Read-State "$before\$name.csv")
    $b = [Collections.Generic.HashSet[string]] @(Read-State "$after\$name.csv")
    "== $name"
    $a | Where-Object { -not $b.Contains($_) } | ForEach-Object { "gone: $_" }
    $b | Where-Object { -not $a.Contains($_) } | ForEach-Object { "new:  $_" }
}
```

## 6. Watch for somebody undoing it

For as long as the hold lasts, repeat step 4 every hour. An account that is on again, or a policy that you didn't make, means that somebody still has power over the domain. Then start the [full lockdown](#/d10).

## Exit criteria

Don't say "contained" until every line is true. Print the list and have two people sign it.

- [ ] The old password was refused by NTLM on every controller, and by Kerberos.
- [ ] The old ticket opened nothing new, 20 minutes after the cut.
- [ ] Every controller shows the same krbtgt version, and both resets are done if they could have had the key.
- [ ] Nobody has power over the domain whom you can't explain.
- [ ] No policy starts a program that you can't explain.
- [ ] Every machine that they were on is isolated, and nothing answers from it.
- [ ] Every account that signed in to those machines is off or has a new password.
- [ ] Every other domain of the forest passed the same list.
- [ ] The link to the cloud is cut, or the cloud side is [proven clean](#/prove) too.
- [ ] [The hold](#/onprem-tokens/work-out-your-hold) is over: 10 hours after the last cut, for tickets to single servers.
- [ ] The way in is closed, and not only the account that came through it.

After that, [recover](#/recover) in rings: administrators first, controllers second, everybody else later.

Before you tell anybody, read [what to say to whom](#/prove/what-to-tell-people).
