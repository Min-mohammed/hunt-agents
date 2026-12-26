(
RUN=no                       # no only shows. yes switches the versions off. undo switches them on again
PROJECT='{{GCP_PROJECT}}'
SECRETS=''                   # empty means every secret in the project, except regional ones. Or name them, with spaces between

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
file="secrets-off-$PROJECT.txt"; failed=0; n=0
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of what was switched off."
  left=$(mktemp)      # what isn't undone now stays in the record
  while read -r s v; do
    [ -z "$SECRETS" ] || [[ " $SECRETS " == *" $s "* ]] || { echo "$s $v" >> "$left"; continue; }
    if gcloud secrets versions enable "$v" --secret "$s" > /dev/null; then echo "on again: $s version $v"; else echo "FAILED: $s version $v" >&2; echo "$s $v" >> "$left"; failed=1; fi
  done < "$file"
  cat "$left" > "$file"
  exit "$failed"
fi
on() { gcloud secrets versions list "$1" --filter 'state=ENABLED' --format 'value(name.basename())'; }
[ -n "$SECRETS" ] || SECRETS=$(gcloud secrets list --format 'value(name.basename())' | tr '\n' ' ')
all_off() { local left; left=$(on "$s") && [ -z "$left" ]; }
for s in $SECRETS; do
  if ! versions=$(on "$s"); then echo "NOT READ: $s" >&2; failed=1; continue; fi
  for v in $versions; do
    n=$((n + 1)); echo "$s version $v"
    [ "$RUN" = yes ] || continue
    grep -qsxF -- "$s $v" "$file" || echo "$s $v" >> "$file"
    gcloud secrets versions disable "$v" --secret "$s" > /dev/null || true
  done
  [ "$RUN" = no ] || again all_off || { echo "STILL ON: $s" >&2; failed=1; }
done
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would switch off these $n versions, and programs that read them get an error."
else echo "$n versions are off. Whoever read one before still has the value, so change it where it's used. Google says that a change like this typically works within minutes, but may take a few hours."; fi
)
