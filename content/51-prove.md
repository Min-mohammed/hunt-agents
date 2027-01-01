---
id: prove
path: /reference/prove-containment
title: "Azure: verify containment, and check that they're really out"
nav: Verify containment
also: "Check that they're really out"
group: Check and recover
desc: Try an old token again, watch for anything that comes back, and sign off against a list. It's over when the last stolen token is dead.
---

A command that ended without an error isn't proof. A stolen token that is refused is. First read every name again, then do the four checks below it. Do that every time, whichever page or switch you used.

## When somebody asks "is it contained?"

Don't answer from memory. Answer these four questions, and say for each one how you know:

| Question | How to find out | What a good answer looks like |
| --- | --- | --- |
| Can their names still do anything? | [Read every name again](#/prove/read-every-name-again). A name is each person, app and identity that was compromised | Nothing is open, and nothing was left unread |
| Does an old token still work? | [Replay one that you took before the cut](#/prove/1-replay-a-token-you-took-before-the-cut) | It was let in before the cut and refused after it |
| Did anything happen since the cut? | The hunts under [2](#/prove/2-look-for-anything-that-got-through) and [3](#/prove/3-watch-for-someone-undoing-it) | No row marked `Allowed`, no change by a stranger, and no hole in the logs |
| Is the waiting time over? | Work out the [hold](#/tokens/work-out-your-hold-time) from your last cut | It has passed, and you did all of this once more after it |

This works for cuts that somebody else made too. You need the list of names, the time of the first cut, and an account that may read. Until all four are answered, say "no way in found so far", not "contained". You can only vouch for the names on your list: nobody can prove that no other name was stolen.

## Read every name again

This asks Microsoft what one person, app or managed identity can still do. It only reads. Run it once for every name on your list, and keep what it prints.

```azurecli risk=readonly title="What can this name still do?"
ID="<object-id>"                 # object ID of the person, app (enterprise application) or managed identity
CUT="<YYYY-MM-DDTHH:MM:SSZ>"     # when the first cut was made, in UTC
G=https://graph.microsoft.com/v1.0; A=https://management.azure.com; OPEN=0; LEFT=0; GAPS=0; OFF=no
open_()  { OPEN=$((OPEN + 1)); echo "OPEN      $1"; }
left()   { if [ "$OFF" = yes ]; then LEFT=$((LEFT + 1)); echo "LEFT      $1"; else open_ "$1"; fi; } # it can't sign in any more, but the right is still there
closed() { echo "closed    $1"; }
unread() { GAPS=$((GAPS + 1)); echo "NOT READ  $1"; }
# Follows every page of a list. Fails when one page can't be read
all() { local U="$1" P; while [ -n "$U" ]; do P=$(az rest --method GET --url "$U" -o json 2>/dev/null </dev/null) || return 1; jq -c '.value[]' <<<"$P" || return 1; U=$(jq -r '."@odata.nextLink" // .nextLink // empty' <<<"$P"); done; }
# Prints one line for each thing that is left, or that nothing is
check() { # what, the list, how to name one entry
  if [ -z "$2" ]; then closed "no $1"; else while IFS= read -r L; do left "$1: $L"; done < <(jq -r "$3" <<<"$2"); fi; }
look() {
  [[ $ID =~ ^[0-9a-fA-F-]{36}$ ]] || { echo "STOPPED: put the object ID in the first line"; return; }
  CUTS=$(date -u -d "$CUT" +%s 2>/dev/null) && [ "$CUTS" -le "$(date +%s)" ] || { echo "STOPPED: put the time of the first cut in the second line, in UTC and not in the future"; return; }
  ME=$(az rest --method POST --url "$G/directoryObjects/getByIds" --headers Content-Type=application/json --body "{\"ids\":[\"$ID\"],\"types\":[\"user\",\"servicePrincipal\"]}" -o json 2>/dev/null) || { echo "STOPPED: Microsoft Graph couldn't be read. Are you signed in?"; return; }
  KIND=$(jq -r '.value[0]."@odata.type" // "none"' <<<"$ME"); echo "Checking $(jq -r '.value[0] | .userPrincipalName // .displayName // "a name that isn\u0027t in this directory any more"' <<<"$ME") at $(date -u +%FT%TZ)"

  # 1. Can it sign in?
  case "$KIND" in
    *user)
      if U=$(az rest --method GET --url "$G/users/$ID?\$select=accountEnabled,onPremisesSyncEnabled,signInSessionsValidFromDateTime" -o json 2>/dev/null); then
        [ "$(jq -r .accountEnabled <<<"$U")" = false ] && { OFF=yes; closed "the account is disabled"; } || open_ "the account can sign in"
        FROM=$(jq -r '.signInSessionsValidFromDateTime // empty' <<<"$U"); FROMS=$(date -u -d "${FROM:-none}" +%s 2>/dev/null)
        if [ -z "$FROMS" ]; then OFF=no; unread "when its sessions were ended"; elif [ "$FROMS" -ge "$CUTS" ]; then closed "sessions from before $FROM are refused"; else OFF=no; open_ "sessions were not ended since the cut, last on $FROM"; fi
        [ "$(jq -r .onPremisesSyncEnabled <<<"$U")" != true ] || unread "Active Directory. The account comes from there, so check that it is disabled there too"
      else unread "whether the account can sign in"; fi
      L=$(all "$G/users/$ID/oauth2PermissionGrants") && check "app allowed by this person" "$L" '"\(.clientId) with \(.scope)"' || unread "apps that this person allowed";;
    *servicePrincipal)
      if S=$(az rest --method GET --url "$G/servicePrincipals/$ID?\$select=appId,accountEnabled,servicePrincipalType,passwordCredentials,keyCredentials" -o json 2>/dev/null); then
        if [ "$(jq -r .servicePrincipalType <<<"$S")" = ManagedIdentity ]; then
          unread "machines that can ask for its tokens, and its federated trusts. Look at the identity in the Azure portal"
        else
          [ "$(jq -r .accountEnabled <<<"$S")" = false ] && { OFF=yes; closed "the app is disabled"; } || open_ "the app can sign in"
          C=$(jq -c '(.passwordCredentials + .keyCredentials)[]' <<<"$S")
          if R=$(all "$G/applications?\$filter=appId%20eq%20'$(jq -r .appId <<<"$S")'"); then
            if [ -n "$R" ]; then
              C=$(printf '%s\n%s' "$C" "$(jq -c '(.passwordCredentials + .keyCredentials)[]' <<<"$R")" | sed '/^$/d')
              F=$(all "$G/applications/$(jq -r .id <<<"$R")/federatedIdentityCredentials") && check "federated trust" "$F" '"\(.name) for \(.subject // "a pattern")"' || unread "its federated trusts"
            else unread "its secrets in the tenant where the app is registered"; fi
          else unread "its app registration"; fi
          check "secret or certificate" "$C" '"\(.displayName // .keyId), valid until \(.endDateTime)"'
        fi
      else unread "whether the app can sign in"; fi
      L=$(all "$G/servicePrincipals/$ID/appRoleAssignments") && check "permission on another API" "$L" '"\(.appRoleId) on \(.resourceDisplayName)"' || unread "its permissions on other APIs"
      L=$(all "$G/servicePrincipals/$ID/oauth2PermissionGrants") && check "permission to act for people" "$L" '.scope' || unread "its permissions to act for people";;
    *) OFF=yes; closed "it isn't in the directory. A deleted person or app can be restored for 30 days";;
  esac

  # 2. Which groups is it in? Rights can come from there
  WHO="[\"$ID\"]"
  if [ "$KIND" != none ]; then
    if M=$(az rest --method POST --url "$G/directoryObjects/$ID/getMemberGroups" --headers Content-Type=application/json --body '{"securityEnabledOnly":false}' -o json 2>/dev/null); then WHO=$(jq -c --arg id "$ID" '[$id] + .value | map(ascii_downcase)' <<<"$M"); else unread "its groups, and every right that comes from them"; fi
  fi
  WHO=$(jq -c 'map(ascii_downcase)' <<<"$WHO")
  mine() { jq -c --argjson who "$WHO" --arg id "$ID" "$1 as \$p | select(\$p != null and (\$p | ascii_downcase | IN(\$who[]))) | . + {via: (if (\$p | ascii_downcase) == (\$id | ascii_downcase) then \"\" else \", through the group \" + \$p end)}"; }

  # 3. Administrator roles in Entra ID
  if L=$(all "$G/roleManagement/directory/roleAssignments?\$expand=roleDefinition"); then check "administrator role" "$(mine .principalId <<<"$L")" '"\(.roleDefinition.displayName // .roleDefinitionId)\(.via)"'; else unread "its administrator roles"; fi
  if L=$(all "$G/roleManagement/directory/roleEligibilityScheduleInstances?\$expand=roleDefinition"); then check "administrator role that it can switch on" "$(mine .principalId <<<"$L")" '"\(.roleDefinition.displayName // .roleDefinitionId)\(.via)"'; else unread "administrator roles that it can switch on. The Azure CLI often may not read these. Look in Privileged Identity Management"; fi

  # 4. Rights in every subscription that you can see
  SUBS=$(all "$A/subscriptions?api-version=2022-12-01") || SUBS=""
  [ -n "$SUBS" ] || unread "Azure. You can't see any subscription"
  while IFS=$'\t' read -r SUB NAME; do
    [ -n "$SUB" ] || continue
    if L=$(all "$A/subscriptions/$SUB/providers/Microsoft.Authorization/roleAssignments?api-version=2022-04-01"); then check "Azure role in $NAME" "$(mine .properties.principalId <<<"$L")" '"\(.properties.roleDefinitionId | split("/") | last) on \(.properties.scope)\(.via)"'; else unread "Azure roles in $NAME"; fi
    if L=$(all "$A/subscriptions/$SUB/providers/Microsoft.Authorization/roleEligibilityScheduleInstances?api-version=2020-10-01"); then check "Azure role that it can switch on in $NAME" "$(mine .properties.principalId <<<"$L")" '"\(.properties.roleDefinitionId | split("/") | last) on \(.properties.scope)\(.via)"'; else unread "Azure roles that it can switch on in $NAME"; fi
    if L=$(all "$A/subscriptions/$SUB/providers/Microsoft.KeyVault/vaults?api-version=2023-07-01"); then check "vault access list in $NAME" "$(jq -c '. as $v | .properties.accessPolicies[]? | {objectId, vault: $v.name}' <<<"$L" | mine .objectId)" '"\(.vault)\(.via)"'; else unread "vault access lists in $NAME"; fi
  done < <(jq -r '[.subscriptionId, .displayName] | @tsv' <<<"$SUBS")

  echo
  if [ "$OPEN" -gt 0 ]; then echo "NOT CONTAINED. $OPEN still open, $LEFT left, $GAPS not read"
  elif [ "$GAPS" -gt 0 ]; then echo "NOTHING FOUND OPEN, BUT NOT PROVEN. $GAPS not read, $LEFT left. Check those by hand"
  elif [ "$LEFT" -gt 0 ]; then echo "IT CAN'T SIGN IN, BUT RIGHTS ARE LEFT: $LEFT. A token from before the cut can use them until it runs out"
  else echo "NOTHING FOUND OPEN for this name. Go on with the next checks: an old token can still live"; fi
}
look
```

What the words mean:

- `OPEN`: this name can use it now. Close it and run the script again.
- `LEFT`: the name can't sign in any more, but the right is still there. A token from before the cut can use it until it runs out, and it comes back when somebody switches the account on again. Remove it, or write down why it may stay.
- `NOT READ`: your account, or the Azure CLI, may not see that part. It isn't a good sign or a bad one. Look there by hand and write down what you found.

An Azure role is shown by its ID. `az role definition list --name <ID> --query "[].roleName" -o tsv` says which one it is.

The script doesn't know the services with a login of their own, such as a database, a storage key, or a Kubernetes cluster. It also can't see groups that a person may still switch on in Privileged Identity Management. [What each stolen thing needs](#/tokens) lists them. Azure can take up to 10 minutes to act on a role that was removed, and a right at a management group can take several hours.[^rbac-ts]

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
- [ ] Every identity that was involved is disabled or has no roles, including roles through groups and eligible assignments. [Reading every name again](#/prove/read-every-name-again) printed nothing marked `OPEN`, and somebody looked by hand at everything marked `NOT READ`.
- [ ] Every password and key that they could read is on the list for changing, with an owner.
- [ ] The hold time has passed: [90 minutes for app tokens, 25 hours for managed identities](#/tokens).
- [ ] No new sign-in, token, web shell, task or pod from the hunts on the scenario page for 24 hours.
- [ ] Logs were flowing the whole time. The [log gap hunt](#/hunts) shows no hole.
- [ ] The way in is closed, not only the attacker's session.
- [ ] Every step of [Sweep for persistence](#/sweep) has a result, including the services you don't use.

## What to tell people

| Audience | Say | Don't say |
| --- | --- | --- |
| Executives | What is cut, what still runs, when the hold ends, what you need from them | "Contained", before the list above is done |
| Service owners | What is off, when it may return, who decides | A time you can't keep |
| Regulators and counsel | What data the identity could read, and what the logs prove it did read | That no data was taken, because the logs are quiet |
