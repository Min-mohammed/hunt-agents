(
RUN=no                       # no only shows. yes cuts it off. undo turns it on again, without the stolen key
PROJECT='{{GCP_PROJECT}}'
ACCOUNT='{{GCP_ACCOUNT}}'    # name@project.iam.gserviceaccount.com
STOLEN=''                    # for undo: IDs of the stolen keys, which stay off, with spaces between. Or none, if no key was stolen

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
[ -z "$(gcloud config get-value auth/impersonate_service_account 2> /dev/null)" ] || stop "gcloud acts as a service account for you. Run this as yourself: gcloud config unset auth/impersonate_service_account"
[ "$(gcloud config get-value account 2> /dev/null)" != "$ACCOUNT" ] || stop "$ACCOUNT is the account you're using."
[[ $ACCOUNT == *.gserviceaccount.com ]] || stop "$ACCOUNT is a person or a group. Take their roles away instead, and suspend the person in the Google Admin console."
sa=$(gcloud iam service-accounts describe "$ACCOUNT" --format json) || stop "$ACCOUNT isn't one of the service accounts of $PROJECT. Google's own agents can't be switched off this way."
home=$(jq -r .projectId <<< "$sa")
[ "$home" = "$PROJECT" ] || stop "$ACCOUNT belongs to project $home, not $PROJECT."
keys() { gcloud iam service-accounts keys list --iam-account "$ACCOUNT" --managed-by user --format json; }
list=$(keys)
file="before-$ACCOUNT.json"

echo "$ACCOUNT, $(jq -r 'if .disabled then "off" else "on" end' <<< "$sa")"
jq -r '.[] | "  key \(.name | split("/") | last)  since \(.validAfterTime)  \(if .disabled then "off" else "on" end)"' <<< "$list"
if roles=$(gcloud projects get-iam-policy "$PROJECT" --format json); then jq -r --arg m "serviceAccount:$ACCOUNT" '.bindings[]? | select(.members | index($m)) | "  role \(.role)"' <<< "$roles"; else echo "  its roles can't be read with your account"; fi
if users=$(gcloud iam service-accounts get-iam-policy "$ACCOUNT" --format json); then jq -r '.bindings[]? | "  can be used by \(.members | join(", ")) through \(.role)"' <<< "$users"; else echo "  who may act as it can't be read with your account"; fi
if machines=$(gcloud compute instances list --format json 2> /dev/null); then jq -r --arg a "$ACCOUNT" '.[] | select(any(.serviceAccounts[]?; .email == $a)) | "  runs \(.name) in \(.zone | split("/") | last), which loses its access"' <<< "$machines"; fi
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would switch off the account and its keys. Everything that runs as it stops working."; exit; fi

failed=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:5}" >&2; failed=1; }; }
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of how it was."
  [ -n "$STOLEN" ] || stop "Put the ID of the stolen key in STOLEN, or it would work again. Write none if no key was stolen."
  for k in $STOLEN; do [ "$k" = none ] || jq -e --arg k "$k" 'any(.keys[]; .name | endswith("/" + $k))' "$file" > /dev/null || stop "$ACCOUNT had no key with the ID $k."; done
  for k in $(jq -r --arg s "$STOLEN" '($s | split(" ")) as $s | .keys[] | select(.disabled | not) | .name | split("/") | last | select(. as $k | $s | index($k) | not)' "$file"); do try gcloud iam service-accounts keys enable "$k" --iam-account "$ACCOUNT"; done
  [ "$(jq -r '.account.disabled // false' "$file")" = true ] || try gcloud iam service-accounts enable "$ACCOUNT"
  [ "$failed" = 0 ] || exit 1
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  echo "$ACCOUNT is on again. Stolen keys that stay off: $STOLEN. Delete them when the investigation is over."
  exit
fi
[ -s "$file" ] || jq -n --argjson a "$sa" --argjson k "$list" '{account: $a, keys: $k}' > "$file"
# Switching off a key only stops new tokens. Switching off the account also stops the ones that were already issued, so that goes first
try gcloud iam service-accounts disable "$ACCOUNT"
for k in $(jq -r '.[] | select(.disabled | not) | .name | split("/") | last' <<< "$(keys)"); do try gcloud iam service-accounts keys disable "$k" --iam-account "$ACCOUNT"; done
is_off() { [ "$(gcloud iam service-accounts describe "$ACCOUNT" --format json | jq -r .disabled)" = true ]; }
keys_off() { left="can't be read"; left=$(keys | jq -r '[.[] | select(.disabled | not) | .name | split("/") | last] | join(" ")') && [ -z "$left" ]; }
again is_off || { echo "STILL ON: $ACCOUNT" >&2; failed=1; }
again keys_off || { echo "KEYS STILL ON: $left" >&2; failed=1; }
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
echo "$ACCOUNT is off, with its keys. The record for undo is $PWD/$file"
echo "Leave it off for at least an hour. A token from before the cut lives that long, and works again if the account does."
)
