---
id: vault
path: /key-vault-contents
title: "Compromised key vault: contain everything that was in it"
tech: Contain the secrets, certificates and keys of an Azure Key Vault
nav: Compromised key vault
also: Everything in a key vault was read
group: Stop the attacker
checked: 2026-12-28
desc: The attacker opened a key vault and copied the passwords, certificates and keys in it. This page lists what was inside, finds what each one opens, and makes the copies worthless.
---

Closing the vault stops the attacker from reading more. It does nothing to what they have copied. Each copy keeps working until you change it **at the place that made it**: the database, the app, the storage account, the other company. A new value in the vault alone changes nothing.

So this takes two moves. Close the vault, then replace everything that was in it. The three kinds of things in a vault behave differently:

| What was in the vault | Can they have a copy? | What makes it worthless |
| --- | --- | --- |
| **Secret**: a password, a key for a service, a connection string | Yes. Whoever may read it gets the value itself | A new one from the place that made it, and the old one switched off there |
| **Certificate** | Yes, with its private key, if the certificate is marked as exportable[^kv-cert] | A new certificate with a new key everywhere it's used. The old one taken off every app that trusts it, and revoked by whoever issued it |
| **Key** | No. The private part can't leave the vault, and a backup of it only opens inside Azure[^kv-key][^kv-backup] | Taking away their access. But what they unlocked or signed with it while they had access stays unlocked and signed |

> [!IMPORTANT]
> If the vault's log was off, or you can't tell what was read, treat **everything** in the vault as copied. That includes older versions that are still switched on.

## Contain

:::step close | Close the vault first | Up to 10 min | Reading more, also the new values | disruptive
If you replace a password while the attacker can still read the vault, they read the new one too. Do these first:

1. Take away the rights of every account and app that the attacker holds, with [scenario 1, step 2](#/s1/strip).
2. Close the vault's network with [scenario 1, step 3](#/s1/network). The scripts below have to reach the vault, so allow the one address that you work from. That step has a script for it.

Are there many vaults? [K7](#/k7/data) closes all of them in a subscription. Then do the steps below once for each vault.
:::

:::step list | List everything that is in it | Minutes | Nothing. This is your work list | readonly
The script lists every secret, certificate and key with all its versions, and the ones that were deleted but can still be brought back. It doesn't open any of them. Your account needs the role Key Vault Reader or a stronger one.[^kv-roles] In a vault with access policies, it needs `list` for all three kinds, and `get` for certificates.

```azurecli risk=readonly title="List everything in the vault, without opening anything"
(
KV="{{KV}}"; OUT="vault-$KV-list-$(date -u +%Y%m%dT%H%M%SZ).tsv"; BAD=0
: > "$OUT" || exit 1
for KIND in secret certificate key; do
  NAMES=$(az keyvault $KIND list --vault-name "$KV" --query "[].name" -o tsv </dev/null) || { echo "FAILED: could not list each $KIND"; BAD=$((BAD+1)); continue; }
  for NAME in $NAMES; do
    NOTE=-
    if [ $KIND = certificate ]; then
      NOTE=$(az keyvault certificate show --vault-name "$KV" --name "$NAME" --query "policy.keyProperties.exportable" -o tsv </dev/null) || NOTE=unknown
      case "$NOTE" in [Tt]rue) NOTE="its key can be copied";; [Ff]alse) NOTE="its key can't be copied";; *) NOTE="can't tell if its key can be copied";; esac
    fi
    ROWS=$(az keyvault $KIND list-versions --vault-name "$KV" --name "$NAME" -o json </dev/null) &&
      jq -r --arg k "$KIND" --arg n "$NAME" --arg note "$NOTE" 'sort_by(.attributes.created) | reverse | .[]
        | [$k, $n, ((.id // .kid) | split("/") | last), (if .attributes.enabled then "on" else "off" end), .attributes.created[0:19], (if $k == "secret" then (.contentType // "-") else $note end)] | @tsv' <<<"$ROWS" >> "$OUT" ||
      { echo "FAILED: could not read the versions of $KIND $NAME"; BAD=$((BAD+1)); }
  done
  GONE=$(az keyvault $KIND list-deleted --vault-name "$KV" --query "[].name" -o tsv </dev/null) || { echo "FAILED: could not list each deleted $KIND"; BAD=$((BAD+1)); }
  for NAME in $GONE; do printf '%s\t%s\t-\tdeleted\t-\t-\n' "$KIND" "$NAME" >> "$OUT"; done
done
awk -F'\t' '{ printf "%-12s %-40s %-8s %-20s %s\n", $1, $2, $4, $5, $6 }' "$OUT"
[ $BAD = 0 ] && echo "$(grep -c . "$OUT") versions saved in $OUT" || echo "NOT COMPLETE. $BAD parts could not be read, so $OUT is missing something"
)
```

Every certificate also has a secret and a key with the same name behind it. The list shows it once, as a certificate.

Then see what the attacker really opened. Put their accounts and addresses into your values, and run this search. A row with `SecretBackup`, `KeyBackup` or `CertificateBackup` is worse than a single read: a backup can be opened in another vault in the same subscription and region of the world.[^kv-backup] Look for new vaults there.

{{query:kv-reads}}

Start with what they read. Then do the rest as well, because this search only knows the accounts and addresses that you gave it.
:::

:::step open | Find out what each secret opens | Minutes | Nothing. This is detection | readonly
Often the name says it. Where it doesn't, this script opens each secret and looks at its shape. It never shows a value. It needs a second or two for each. It prints what kind of password it is and where it belongs, such as the name of the storage account or of the database user. For an app's password it shows the first three characters, because Entra ID shows the same three beside each password,[^app-hint] and names the apps where they match. For a certificate it names the apps that accept it.

> [!CAUTION]
> The script reads real passwords into the window's memory. Run it only on a clean computer or in Cloud Shell, and with an account that the attacker never touched. The vault's log will show your account reading everything, so write down the time.

Run it in the same folder as step 2. Your account needs the role Key Vault Secrets User, and Key Vault Reader for the certificates.[^kv-roles]

```azurecli risk=readonly title="Say what each secret opens, without showing it"
(
KV="{{KV}}"; LIST=$(ls -t vault-"$KV"-list-*.tsv 2>/dev/null | head -n 1); BAD=0
[ -n "$LIST" ] || { echo "STOPPED: no list for $KV in this folder. Run the script in step 2 first."; exit 1; }
OUT="vault-$KV-opens-$(date -u +%Y%m%dT%H%M%SZ).tsv"; : > "$OUT" || exit 1
APPS=$(az ad app list --all --query "[].{n:displayName, id:appId, h:passwordCredentials[].hint, c:keyCredentials[].customKeyIdentifier}" -o json </dev/null) || { APPS=''; echo "FAILED: could not read your apps, so no app is named below"; BAD=$((BAD+1)); }
LOOK='
def part(re): ([capture(re; "i").x] | first // "?");
.value // "" |
if test("AccountEndpoint=.*AccountKey="; "i") then ["Cosmos DB key", part("AccountEndpoint=https?://(?<x>[^/:;]+)")]
elif test("AccountKey="; "i") then ["Storage account key", part("AccountName=(?<x>[^;]+)")]
elif test("SharedAccessKey="; "i") then ["Service Bus, Event Hubs or IoT Hub key", part("(Endpoint=sb://|HostName=)(?<x>[^/;]+)") + ", policy " + part("SharedAccessKeyName=(?<x>[^;]+)")]
elif test("[?&]sig=") or test("SharedAccessSignature="; "i") then ["Link with a signature (SAS)", part("://(?<x>[^/?;]+)") + ", ends " + part("[?&]se=(?<x>[0-9-]{10})")]
elif test("(gh[pousr]_[A-Za-z0-9]{20}|github_pat_)") then ["GitHub token", "-"]
elif test("^(postgres(ql)?|mysql|mariadb|mongodb([+]srv)?|rediss?|amqps?|mssql|sqlserver)://[^:/@]*:.*@"; "i") then ["Database or queue login", "user " + part("://(?<x>[^:/@]*):") + " on " + part(".*@(?<x>[A-Za-z0-9.-]+)")]
elif test("(password|pwd) *="; "i") and test("(server|data source|host|address) *="; "i") then ["Database login", "user " + part("(^|[; ])(user id|uid|username|user name|user) *= *(?<x>[^; ]+)") + " on " + part("(^|[; ])(server|data source|host|address) *= *(?<x>[^; ]+)")]
elif test("^[A-Za-z0-9_.~-]{3}[78]Q~[A-Za-z0-9_.~-]{30,40}$") then ["App password (Entra ID)", "starts with " + .[0:3]]
elif test("(AKIA|ASIA)[A-Z0-9]{16}") then ["AWS access key", part("(?<x>(AKIA|ASIA)[A-Z0-9]{16})")]
elif test("\"service_account\"") then ["Google Cloud key file", part("\"client_email\" *: *\"(?<x>[^\"]+)")]
elif test("PRIVATE KEY-----") then ["Private key, for SSH or a certificate", "-"]
elif test("^eyJ[A-Za-z0-9_-]+[.]") then ["Signed pass (JWT)", "-"]
elif test("^sk-") then ["Key for an AI or payment service", "-"]
elif test("^AIza") then ["Google API key", "-"]
elif test("^xox[a-z]-") then ["Slack token", "-"]
elif test("^[A-Za-z0-9+/]{86}==$") then ["Azure key, such as storage, Cosmos DB or Batch", "ask its owner which"]
else ["Not recognized", "ask its owner"] end'
while IFS=$'\t' read -r KIND NAME VER STATE MADE REST; do
  WHAT=""
  if [ "$STATE" = off ]; then WHAT=$(printf 'Switched off\tcan be read once it is on again')
  elif [ "$STATE" = deleted ]; then WHAT=$(printf 'Deleted\tcan be brought back and read')
  elif [ "$KIND" = secret ]; then
    WHAT=$(set -o pipefail; az keyvault secret show --vault-name "$KV" --name "$NAME" --version "$VER" -o json </dev/null | jq -r "$LOOK | map(gsub(\"[^ -~]\"; \"?\")[0:120]) | @tsv")
    HINT=$(sed -n 's/^App password (Entra ID)\tstarts with //p' <<<"$WHAT")
    [ -z "$HINT" ] || [ -z "$APPS" ] || WHAT="$WHAT, may belong to: $(jq -r --arg h "$HINT" '[.[] | select((.h // []) | index($h)) | "\(.n) (\(.id))"] | if length == 0 then "no app in this tenant" else join(", ") end' <<<"$APPS")"
  elif [ "$KIND" = certificate ]; then
    HEX=$(az keyvault certificate show --vault-name "$KV" --name "$NAME" --version "$VER" --query x509ThumbprintHex -o tsv </dev/null | tr 'a-f' 'A-F')
    if [ -n "$HEX" ] && [ -z "$APPS" ]; then WHAT=$(printf 'Certificate\tyour apps could not be read')
    elif [ -n "$HEX" ]; then
      B64=$(printf "$(sed 's/../\\x&/g' <<<"$HEX")" | base64)
      WHAT=$(printf 'Certificate\t%s' "$(jq -r --arg h "$HEX" --arg b "$B64" '[.[] | select((.c // []) | any(. == $b or (ascii_upcase? // "") == $h)) | "\(.n) (\(.id))"] | if length == 0 then "no app signs in with it. Look for web sites and gateways" else "signs in as: " + join(", ") end' <<<"$APPS")")
    fi
  else continue; fi
  [ -n "$WHAT" ] || { WHAT=$(printf 'FAILED\tcould not be read'); BAD=$((BAD+1)); }
  printf '%s\t%s\t%s\t%s\t%s\n' "$KIND" "$NAME" "$VER" "$MADE" "$WHAT" | tee -a "$OUT" | awk -F'\t' '{ printf "%-12s %-32s %-11s %-42s %s\n", $1, $2, substr($4, 1, 10), $5, $6 }'
done < "$LIST"
[ $BAD = 0 ] && echo "saved in $OUT" || echo "NOT COMPLETE. $BAD parts could not be read. Saved in $OUT"
)
```

`Not recognized` doesn't mean harmless. Most passwords for a person, a device or another company's service have no shape of their own. Ask the owner of the application that uses it.

The app's three characters are a hint and no proof, because two passwords can start alike. Passwords that sit on an enterprise application (service principal) and not on the app registration aren't searched.
:::

:::step change | Replace each secret where it was made | Hours | The copies the attacker has | disruptive
Work from the top. The first rows give an attacker control of other things, so they come first.

| What it is | How to make the copy worthless |
| --- | --- |
| App password (Entra ID) | [Remove every password and certificate of the app](#/s2/creds), then give it a new one |
| Password of an administrator or of a machine | [Reset the administrator](#/s12/passes), or [the local administrators](#/d9/local) |
| GitHub token, or a password for your build system | [Revoke the tokens](#/s16/tokens), then [the pipeline's secrets](#/s16/rotate) |
| Kubernetes admin file | [Change the cluster's certificates](#/services), under Kubernetes |
| Storage account key, or a link with a signature | [Renew both keys](#/s7/rotate). Renewing one leaves links signed with the other alive |
| Database login | [End the open connections, then change the password](#/s14/sessions) |
| Cosmos DB, Service Bus and Event Hubs keys | [Contain one Azure service](#/services) has the command for each. Renew the second key too |
| Key for an AI service | [Renew both keys](#/s13/keys) |
| AWS access key | [Switch the key off](#/a1) |
| Google Cloud key file | [Switch off the account behind it](#/g1) |
| Anything from another company | Sign in there, make a new key and **delete the old one**. Many services keep the old one alive until you do. Ask them for a list of what the old key was used for |

Put the new value into the vault only when the attacker's way into it is closed. This asks for the value, so that it doesn't end up in your window's history:

```azurecli risk=reversible title="Store the new value as a new version"
(
umask 077; TMP=$(mktemp) || exit 1; trap 'rm -f "$TMP"' EXIT
read -rs -p "New value: " NEW; echo
[ -n "$NEW" ] || { echo "STOPPED: nothing was typed, so nothing was stored"; exit 1; }
printf '%s' "$NEW" > "$TMP"
az keyvault secret set --vault-name "{{KV}}" --name "<secret-name>" --file "$TMP" --encoding utf-8 -o none && echo "stored" || echo "FAILED: the new value was not stored"
)
```

Then restart the application, or wait until it asks the vault again. Some programs read a secret only when they start.
:::

:::step certs | Replace the certificates | Hours to days | Pretending to be your site or your app | disruptive
Do this for each certificate whose key can be copied. If step 2 says that it can't, the attacker could only use it through the vault, and closing the vault has ended that.

1. **Make a new one with a new key.** Check first that the vault doesn't use the old key again:

```azurecli risk=readonly title="Does this certificate keep its old key when it's renewed?"
az keyvault certificate show --vault-name "{{KV}}" --name "<certificate-name>" \
  --query "{issuer: policy.issuerParameters.name, keepsOldKey: policy.keyProperties.reuseKey, keyCanBeCopied: policy.keyProperties.exportable}" -o json
```

If `keepsOldKey` is `true`, a renewal is useless here, because the attacker has that key. The next script sets it to `false`. It works when the issuer is `Self` or a certificate company that is connected to the vault. If the issuer is `Unknown` or empty, order a new certificate from whoever made the old one, with a new key, and import it.

```azurecli risk=disruptive title="Make a new version with a new key"
(
KV="{{KV}}"; NAME="<certificate-name>"
P=$(az keyvault certificate show --vault-name "$KV" --name "$NAME" --query policy -o json </dev/null) || { echo "STOPPED: could not read $NAME. Nothing was changed."; exit 1; }
ISSUER=$(jq -r '.issuerParameters.name // "Unknown"' <<<"$P")
[ "$ISSUER" != Unknown ] || { echo "STOPPED: the vault can't renew $NAME by itself. Order a new one with a new key, and import it."; exit 1; }
az keyvault certificate create --vault-name "$KV" --name "$NAME" --policy "$(jq '.keyProperties.reuseKey = false' <<<"$P")" -o none \
  && echo "$NAME has a new version from $ISSUER" || echo "FAILED: $NAME has no new version"
)
```

2. **Bring it to every place that uses it.** App Service fetches a new version from the vault within 24 hours, or right away if you select **Sync**.[^app-cert-sync] Other places need it by hand.
3. **Take the old one off every app that accepts it.** Step 3 named them. The app takes the certificate as its password, so don't count on revoking it to stop them there. [Remove it from the app](#/s2/creds).
4. **Have the old one revoked** by the company or the server that issued it. Give the reason "key compromise". Key Vault can't do that for you. A self-signed certificate can't be revoked, so remove it wherever it's trusted.

Was it a certificate that signs people in, such as the one of AD FS? Then it's an emergency of its own: [replace it twice](#/s15/adfs).
:::

:::step keys | Decide about the keys | Hours | What they could unlock later | disruptive
Nobody can carry a key away. But whoever may use it can have the vault unlock things, and keep the result. In the search in step 2, look for `KeyDecrypt`, `KeyUnwrap` and `KeySign`.

- **They unlocked something.** Whatever that key protects counts as read. Encrypt it again with a new key, if the attacker has the encrypted copy too.
- **They signed something.** Everything signed with that key since the attacker came in is in doubt. Sign it again with a new key, and tell whoever checks the signature to refuse the old one.
- **They only looked.** Nothing has to be changed.

```azurecli risk=reversible title="Make a new version of a key"
az keyvault key rotate --vault-name "{{KV}}" --name "<key-name>" --query "key.kid" -o tsv
```

> [!WARNING]
> Don't switch off or delete an old key in a hurry. Storage accounts, disks and databases may be encrypted with it. When the key goes off, a storage account refuses everybody.[^st-cmk] Storage looks for a new version once a day, so wait at least 24 hours before you switch the old one off.[^st-cmk] Data that is encrypted with a deleted key is lost.
:::

:::step off | Switch off the old versions | Minutes | Reading old values again | reversible
Now the vault can help you check your work. This script looks for every secret and certificate that has a version from after the moment you closed the vault, and switches the older versions off. What has no new version gets a line that says `NOT REPLACED YET`, and is left alone. That is what remains of your list.

Put in the moment when you closed the vault, in UTC. The first run only shows what it would do. Your account needs the role Key Vault Administrator, or Secrets Officer and Certificates Officer.[^kv-roles]

```azurecli risk=reversible title="Switch off every version that has been replaced"
(
RUN=no   # change to yes when the practice run looks right
KV="{{KV}}"; CLOSED="<YYYY-MM-DDTHH:MM:SSZ>"
[[ "$CLOSED" =~ ^20[0-9]{2}-[01][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9]Z$ ]] || { echo "STOPPED: put in the time when you closed the vault, such as 2026-12-28T14:30:00Z"; exit 1; }
[[ "$CLOSED" < "$(date -u +%Y-%m-%dT%H:%M:%SZ)" ]] || { echo "STOPPED: that time is in the future. It has to be in UTC."; exit 1; }
DONE="vault-$KV-switched-off.tsv"; TODO=0; BAD=0; N=0
for KIND in secret certificate; do
  NAMES=$(az keyvault $KIND list --vault-name "$KV" --query "[].name" -o tsv </dev/null) || { echo "FAILED: could not list each $KIND"; BAD=$((BAD+1)); continue; }
  for NAME in $NAMES; do
    ROWS=$(az keyvault $KIND list-versions --vault-name "$KV" --name "$NAME" -o json </dev/null) || { echo "FAILED: could not read $KIND $NAME"; BAD=$((BAD+1)); continue; }
    OLD=$(jq -r --arg t "${CLOSED%Z}" '.[] | select(.attributes.enabled and .attributes.created[0:19] <= $t) | .id | split("/") | last' <<<"$ROWS")
    [ -n "$OLD" ] || continue
    if ! jq -e --arg t "${CLOSED%Z}" 'any(.[]; .attributes.enabled and .attributes.created[0:19] > $t)' <<<"$ROWS" >/dev/null; then
      echo "NOT REPLACED YET  $KIND $NAME"; TODO=$((TODO+1)); continue
    fi
    for VER in $OLD; do
      if [ "$RUN" != yes ]; then echo "would switch off  $KIND $NAME $VER"; N=$((N+1)); continue; fi
      if az keyvault $KIND set-attributes --vault-name "$KV" --name "$NAME" --version "$VER" --enabled false -o none </dev/null
      then echo "switched off  $KIND $NAME $VER"; printf '%s\t%s\t%s\n' "$KIND" "$NAME" "$VER" >> "$DONE"; N=$((N+1))
      else echo "FAILED  $KIND $NAME $VER"; BAD=$((BAD+1)); fi
    done
  done
done
[ "$RUN" = yes ] && echo "$N versions switched off, listed in $DONE" || echo "Practice run. $N versions would be switched off. Nothing was changed."
echo "$TODO not replaced yet, $BAD failed"
)
```

A new version in the vault doesn't prove that the old password was changed where it came from. The script can't see that. The next section can.

Does something stop working, because it asked for an old version by its number? Then switch that one on again, and point the program at the new one:

```azurecli risk=reversible title="Undo: switch every one of them on again"
(
DONE="vault-{{KV}}-switched-off.tsv"; [ -s "$DONE" ] || { echo "STOPPED: $DONE isn't here, so there is nothing to undo"; exit 1; }
while IFS=$'\t' read -r KIND NAME VER; do
  az keyvault "$KIND" set-attributes --vault-name "{{KV}}" --name "$NAME" --version "$VER" --enabled true -o none </dev/null && echo "on again  $KIND $NAME $VER" || echo "FAILED  $KIND $NAME $VER"
done < "$DONE"
)
```
:::

## Prove it

Try the **old** value at the place it opened, not at the vault:

- [ ] For each row of the list in step 3, somebody tried the old value and was refused. A refusal by a firewall proves nothing, so try from an address that is let in.
- [ ] The script in step 7 says `0 not replaced yet, 0 failed`. For whatever it still names, the owner has written down why it can stay.
- [ ] Every app and every web site shows the new certificate, and the old one is revoked.
- [ ] The search in step 2 finds no new reads since you closed the vault.
- [ ] No new vault has turned up in the subscription that you can't explain.

[Verify containment](#/prove) has the checks for the rest.

## Prevent

| Control | What it changes next time | Notes |
| --- | --- | --- |
| Managed identities in place of passwords | There is less in the vault to copy | A database or a storage account can trust the application itself |
| A vault for each application | One stolen account opens one application | Rights are given for a whole vault more often than for a single secret |
| Certificates marked as not exportable | The key can't be copied | Doesn't suit a program that needs the file |
| The vault's log switched on, sent elsewhere | You know what was read, and change only that | Without it, everything counts as read |
| A note on each secret: owner, and where to change it | Hours saved | The tags of a secret are a good place |
