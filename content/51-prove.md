---
id: prove
path: /reference/prove-containment
title: "Azure: check that they're really out"
nav: Check that they're really out
group: Check and recover
desc: Try an old token again, watch for anything that comes back, and sign off against a list. It's over when the last stolen token is dead.
---

A command that ended without an error isn't proof. A stolen token that is refused is. Do these four checks every time, whichever page or switch you used.

## 1. Replay a token you took before the cut

You can't use the attacker's copy, so you take one of your own. Before you cut anything, take tokens for a test identity with the same rights as the stolen one. After the cut, use them from a network your rules still allow. If a firewall refuses the call, you learn nothing about the identity.

#### [Bash](#tab/bash)

```bash risk=readonly title="Before the cut: collect tokens for a canary identity"
# Run this on the workload, or signed in as the canary identity
mkdir -p canary && chmod 700 canary
for R in https://management.azure.com https://vault.azure.net https://storage.azure.com https://graph.microsoft.com; do
  az account get-access-token --resource "$R" --query accessToken -o tsv > "canary/$(echo "$R" | tr -dc 'a-z')" && echo "saved $R"
done
```

```bash risk=readonly title="After the cut: replay all four every 30 seconds and print what changed"
check() { # name, url, extra header
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $(cat "canary/$1")" -H "$3" "$2")
  case $CODE in 200|206) R="STILL ALLOWED";; 401|403) R="refused";; *) R="check by hand";; esac
  printf '%s  %-24s %s  %s\n' "$(date -u +%T)" "$1" "$CODE" "$R"
}
while true; do
  check httpsmanagementazurecom "https://management.azure.com/subscriptions/{{SUB_ID}}/resourcegroups?api-version=2021-04-01" "x-ir: 1"
  check httpsvaultazurenet      "https://{{KV}}.vault.azure.net/secrets/<canary-secret>?api-version=7.4" "x-ir: 1"
  check httpsstorageazurecom    "https://{{SA}}.blob.core.windows.net/<container>/<canary-blob>" "x-ms-version: 2023-11-03"
  check httpsgraphmicrosoftcom  "https://graph.microsoft.com/v1.0/users?\$top=1" "x-ir: 1"
  sleep 30
done
```

#### [PowerShell](#tab/ps)

```powershell risk=readonly title="After the cut: replay one saved token against Microsoft Graph and Key Vault"
$graph = Get-Content '.\canary\httpsgraphmicrosoftcom' -Raw
$vault = Get-Content '.\canary\httpsvaultazurenet' -Raw
while ($true) {
    foreach ($t in @(
        @{ Name = 'Graph';     Uri = 'https://graph.microsoft.com/v1.0/users?$top=1'; Token = $graph.Trim() }
        @{ Name = 'Key Vault'; Uri = 'https://{{KV}}.vault.azure.net/secrets/<canary-secret>?api-version=7.4'; Token = $vault.Trim() })) {
        $r = Invoke-WebRequest -Uri $t.Uri -Headers @{ Authorization = "Bearer $($t.Token)" } -SkipHttpErrorCheck
        '{0:HH:mm:ss}  {1,-10} {2}  {3}' -f (Get-Date).ToUniversalTime(), $t.Name, $r.StatusCode, $(if ($r.StatusCode -lt 300) { 'STILL ALLOWED' } else { 'refused' })
    }
    Start-Sleep -Seconds 30
}
```

---

Write down the time each line changes to *refused*. That is your real containment time, and it belongs in the report. Delete the `canary` folder when you're done.

> [!TIP]
> A 403 from Key Vault can mean two things. `ForbiddenByRbac`, or `AccessDenied` on a vault with access policies, means the rights are gone.[^kv-errors] `ForbiddenByFirewall` or `ForbiddenByConnection` means only the network stopped you.

## 2. Look for anything that got through

{{query:after-cut}}

## 3. Watch for someone undoing it

Leave both running for the length of the hold.

{{query:undo-azure}}

{{query:undo-entra}}

## 4. Match your cut list to the log

Every cut should have a row. Export the step log from this site and lay it beside the result.

{{query:containment-log}}

## Exit criteria

Don't say "contained" until every line is true. Print the list and have two people sign it.

- [ ] Every replayed token has been refused, on every service, for at least one hour.
- [ ] The after-the-cut hunt returns no row marked Allowed.
- [ ] No change by anyone outside the response team since the cut.
- [ ] Every identity that was involved is disabled or has no roles, including roles through groups and eligible assignments.
- [ ] Every password and key that they could read is on the list for changing, with an owner.
- [ ] The hold time has passed: [90 minutes for app tokens, 25 hours for managed identities](#/tokens).
- [ ] No new sign-in, token, web shell, task or pod from the hunts on the scenario page for 24 hours.
- [ ] Logs were flowing the whole time. The [log gap hunt](#/hunts) shows no hole.
- [ ] The way in is closed, not only the attacker's session.
- [ ] Every step of [Look for what they left behind](#/sweep) has a result, including the services you don't use.

## What to tell people

| Audience | Say | Don't say |
| --- | --- | --- |
| Executives | What is cut, what still runs, when the hold ends, what you need from them | "Contained", before the list above is done |
| Service owners | What is off, when it may return, who decides | A time you can't keep |
| Regulators and counsel | What data the identity could read, and what the logs prove it did read | That no data was taken, because the logs are quiet |
