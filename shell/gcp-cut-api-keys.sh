(
RUN=no                       # no only shows. yes deletes them. undo brings them back, for 30 days
PROJECT='{{GCP_PROJECT}}'
KEYS=''                      # empty means every API key in the project. Or the IDs of the ones to act on, with spaces between

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
file="api-keys-off-$PROJECT.txt"; failed=0; n=0
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of what was deleted."
  left=$(mktemp)      # what isn't undone now stays in the record
  while read -r id name; do
    [ -z "$KEYS" ] || [[ " $KEYS " == *" $id "* ]] || { echo "$id $name" >> "$left"; continue; }
    if gcloud services api-keys undelete "$id" --location global > /dev/null; then echo "back: $id $name"; else echo "FAILED: $id $name" >&2; echo "$id $name" >> "$left"; failed=1; fi
  done < "$file"
  cat "$left" > "$file"
  exit "$failed"
fi
list() { gcloud services api-keys list --format json; }
all=$(list)
# From version 584 on, gcloud refuses to delete a key that was used in the last 7 days, and a stolen one was. This tells it to go ahead. Older versions don't know the flag
go=(); if [ "$RUN" = yes ]; then help=$(gcloud services api-keys delete --help 2> /dev/null < /dev/null) || help=''; [[ $help != *check-existing-usage* ]] || go=(--no-check-existing-usage); fi
for id in $KEYS; do jq -e --arg i "$id" 'any(.[]; (.name | split("/") | last) == $i)' <<< "$all" > /dev/null || stop "There is no key with the ID $id in $PROJECT."; done
while read -r id opens acts name; do
  [ -n "$id" ] || continue
  [ -z "$KEYS" ] || [[ " $KEYS " == *" $id "* ]] || continue
  n=$((n + 1)); echo "$id  $name  opens: $opens"
  [ "$acts" = - ] || echo "  acts as: $acts. Cut that account as well"
  [ "$RUN" = yes ] || continue
  grep -qs -- "^$id " "$file" || echo "$id $name" >> "$file"
  gcloud services api-keys delete "$id" --location global ${go[@]+"${go[@]}"} > /dev/null || { echo "FAILED: $id" >&2; failed=1; }
done < <(jq -r '.[] | "\(.name | split("/") | last) \([.restrictions.apiTargets[]?.service] | if length == 0 then "every-API-that-is-on" else join(",") end) \(.serviceAccountEmail // "-") \(.displayName // "no name")"' <<< "$all")
if [ "$RUN" = yes ]; then
  gone() { left="can't be read"; left=$(list | jq -r --arg k "$KEYS" '($k | split(" ")) as $k | [.[].name | split("/") | last | select($k == [] or (. as $i | $k | index($i)))] | join(" ")') && [ -z "$left" ]; }
  again gone || { echo "STILL THERE: $left" >&2; failed=1; }
fi
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would delete these $n keys. gcloud has no off switch for a key."
else echo "$n keys deleted. Allow half an hour before you count on it. The record for undo is $PWD/$file"; fi
)
