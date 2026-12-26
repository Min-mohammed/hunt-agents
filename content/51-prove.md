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

You can't use the attacker's copy, so you take one of your own. Before you cut anything, take tokens for a test identity with the same rights as the stolen one. Start the replay before the cut and leave it running, from a network your rules still allow. Then cut the test identity in the same way as the stolen one.

A refusal proves something only if the same token was let in before the cut and hasn't expired. A user or app token often lives for [only 60 to 90 minutes](#/tokens), so take fresh ones just before you cut. If a firewall refuses the call, you learn nothing about the identity.

#### [Bash](#tab/bash)

```bash risk=readonly title="Before the cut: collect tokens for a canary identity"
# Run this on the workload, or signed in as the canary identity
mkdir -p canary && chmod 700 canary
for R in https://management.azure.com https://vault.azure.net https://storage.azure.com https://graph.microsoft.com; do
  az account get-access-token --resource "$R" --query accessToken -o tsv > "canary/$(echo "$R" | tr -dc 'a-z')" && echo "saved $R" || echo "FAILED: no token for $R"
done
```

```bash risk=readonly title="Start before the cut: replay all four every 30 seconds and print what changed"
check() { # name, url, extra header
  EXP=$(jq -rR 'split(".")[1] | gsub("-"; "+") | gsub("_"; "/") | @base64d | fromjson | .exp | floor' "canary/$1" 2>/dev/null)
  # Keep the status and the error code only. The answer itself can hold a secret
  ANSWER=$(curl -s -m 20 -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $(cat "canary/$1")" -H "$3" "$2" | LC_ALL=C grep -aoE '"code": *"[^"]+"|<Code>[^<]+|^HTTP [0-9]{3}$')
  CODE=$(tail -n 1 <<<"$ANSWER"); CODE=${CODE#HTTP }
  WHY=$(sed '$d' <<<"$ANSWER" | tail -n 1 | sed -E 's/^"code": *"|^<Code>|"$//g')
  case "$CODE $WHY" in
    20[06]*) R="STILL ALLOWED"; WHY=""; SEEN="$SEEN $1 ";;
    "403 ForbiddenByFirewall"|"403 ForbiddenByConnection"|"403 AuthorizationFailure") R="stopped by the network, proves nothing";;
    401*|403*)
      if [ -z "$EXP" ]; then R="check by hand: can't read when the token expires"
      elif [ "$(date +%s)" -ge "$EXP" ]; then R="token expired, proves nothing"
      else case "$SEEN" in *" $1 "*) R="refused";; *) R="refused, but never let in before: proves nothing";; esac; fi;;
    *) R="check by hand";;
  esac
  printf '%s  %-24s %s  %s  %s\n' "$(date -u +%T)" "$1" "$CODE" "$R" "$WHY"
}
SEEN=""
while true; do
  check httpsmanagementazurecom "https://management.azure.com/subscriptions/{{SUB_ID}}/resourcegroups?api-version=2021-04-01" "x-ir: 1"
  check httpsvaultazurenet      "https://{{KV}}.vault.azure.net/secrets/<canary-secret>?api-version=7.4" "x-ir: 1"
  check httpsstorageazurecom    "https://{{SA}}.blob.core.windows.net/<container>/<canary-blob>" "x-ms-version: 2023-11-03"
  check httpsgraphmicrosoftcom  "https://graph.microsoft.com/v1.0/users?\$top=1" "x-ir: 1"
  sleep 30
done
```

#### [PowerShell](#tab/ps)

Use PowerShell 7 (`pwsh`) for this one. Windows PowerShell 5.1 doesn't know the option `-SkipHttpErrorCheck`. This script tests Microsoft Graph and Key Vault only. Use the Bash tab for Resource Manager and Storage.

```powershell risk=readonly title="Start before the cut: replay the saved tokens against Microsoft Graph and Key Vault"
& {
$ErrorActionPreference = 'Stop'
$graph = Get-Content '.\canary\httpsgraphmicrosoftcom' -Raw
$vault = Get-Content '.\canary\httpsvaultazurenet' -Raw
function Get-Expiry($Token) {
    $part = $Token.Split('.')[1].Replace('-', '+').Replace('_', '/')
    $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($part.PadRight([math]::Ceiling($part.Length / 4) * 4, '=')))
    [DateTimeOffset]::FromUnixTimeSeconds(($json | ConvertFrom-Json).exp)
}
$seen = @{}; $ends = @{ 'Graph' = Get-Expiry $graph.Trim(); 'Key Vault' = Get-Expiry $vault.Trim() }
while ($true) {
    foreach ($t in @(
        @{ Name = 'Graph';     Uri = 'https://graph.microsoft.com/v1.0/users?$top=1'; Token = $graph.Trim() }
        @{ Name = 'Key Vault'; Uri = 'https://{{KV}}.vault.azure.net/secrets/<canary-secret>?api-version=7.4'; Token = $vault.Trim() })) {
        $code = 'none'; $why = ''; $r = $null
        try {
            $r = Invoke-WebRequest -Uri $t.Uri -Headers @{ Authorization = "Bearer $($t.Token)" } -SkipHttpErrorCheck -TimeoutSec 20 -ErrorAction Stop
            $code = [int]$r.StatusCode
            if ($code -ge 400) { $e = ("$($r.Content)" | ConvertFrom-Json).error; $why = if ($e.innererror.code) { $e.innererror.code } else { $e.code } }
        } catch { if (-not $r) { $why = $_.Exception.Message } }
        $say = if ($code -in 200, 206) { $seen[$t.Name] = $true; 'STILL ALLOWED' }
               elseif ($code -notin 401, 403) { 'check by hand' }
               elseif ($why -in 'ForbiddenByFirewall', 'ForbiddenByConnection') { 'stopped by the network, proves nothing' }
               elseif ([DateTimeOffset]::UtcNow -ge $ends[$t.Name]) { 'token expired, proves nothing' }
               elseif (-not $seen[$t.Name]) { 'refused, but never let in before: proves nothing' }
               else { 'refused' }
        '{0:HH:mm:ss}  {1,-10} {2}  {3}  {4}' -f (Get-Date).ToUniversalTime(), $t.Name, $code, $say, $why
    }
    Start-Sleep -Seconds 30
}
}
```

---

Every line should say *STILL ALLOWED* before you cut. If one doesn't, repair the test first, unless the stolen identity has no rights on that service. Such a line proves nothing, so leave it out. After the cut, write down the time each line changes to *refused*. That is your real containment time, and it belongs in the report. If a token expires while it's still allowed, this test didn't prove the cut. Look for an Azure role or a network path that you missed. Then try to get a new token. If that one is let in, the cut didn't work. If you can't get one, or it's refused, the [hold](#/tokens/work-out-your-hold-time) is what ends the old ones. Delete the `canary` folder when you're done.

> [!TIP]
> A 403 from Key Vault can mean two things, so both scripts print the reason that came with it. `AccessDenied` points to missing rights in the access policy. `ForbiddenByFirewall` means that the network stopped you.[^kv-errors] So does `ForbiddenByConnection`, which a vault with public access off can answer.[^kv-csi] `ForbiddenByRbac` isn't on Microsoft's list. It comes with the message "Caller is not authorized to perform action on resource",[^kv-rbac-msg] and the scripts count it as refused.
>
> Storage answers with a 403 for both reasons too. `AuthorizationPermissionMismatch` means that the role is missing. `AuthorizationFailure` means that its network rules stopped you.[^st-403]

## 2. Look for anything that got through

{{query:after-cut}}

## 3. Watch for someone undoing it

Leave both running for the length of the hold.

{{query:undo-azure}}

{{query:undo-entra}}

## 4. Match your cut list to the log

Look for a row for every cut. The query knows many kinds of cut, but not all that this site makes. If one has no row, look it up in the Activity Log or the Entra audit log before you decide that it failed. Export the step log from this site and lay it beside the result.

{{query:containment-log}}

## Exit criteria

Don't say "contained" until every line is true. Print the list and have two people sign it.

- [ ] Every replayed token was let in before the cut, on every service that the stolen identity could use. After the cut it was refused while it was still valid, and it wasn't let in again for at least one hour, or until it expired. The next line has the only exception.
- [ ] Where a token was let in until it expired, no new one is let in: the identity can't get one, or the service refuses it. The [hold](#/tokens/work-out-your-hold-time) ends the old ones.
- [ ] The after-the-cut hunt returns no row marked `Allowed`, and you have looked at every row marked `Started, no result yet` or `Failed, not refused`.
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
