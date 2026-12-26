(
RUN=no                       # no only shows. yes closes them to the public. undo puts back what was there
PROJECT='{{GCP_PROJECT}}'
BUCKETS=''                   # empty means every bucket in the project. Or name them, with spaces between

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
file="before-buckets-$PROJECT.txt"; failed=0; n=0
state() { gcloud storage buckets describe "gs://$1" --format 'value(public_access_prevention)'; }
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of which ones were open."
  left=$(mktemp)      # what isn't undone now stays in the record
  while read -r b; do
    [ -z "$BUCKETS" ] || [[ " $BUCKETS " == *" $b "* ]] || { echo "$b" >> "$left"; continue; }
    if gcloud storage buckets update "gs://$b" --no-public-access-prevention > /dev/null; then echo "as it was: $b"; else echo "FAILED: $b" >&2; echo "$b" >> "$left"; failed=1; fi
  done < "$file"
  cat "$left" > "$file"
  exit "$failed"
fi
[ -n "$BUCKETS" ] || BUCKETS=$(gcloud storage buckets list --project "$PROJECT" --format 'value(name)' | tr '\n' ' ')
shut() { [ "$(state "$b")" = enforced ]; }
for b in $BUCKETS; do
  if ! was=$(state "$b"); then echo "NOT READ: $b" >&2; failed=1; continue; fi
  [ "$was" != enforced ] || continue
  n=$((n + 1)); echo "could be public: $b"
  [ "$RUN" = yes ] || continue
  grep -qsxF -- "$b" "$file" || echo "$b" >> "$file"
  gcloud storage buckets update "gs://$b" --public-access-prevention > /dev/null || true
  again shut || { echo "STILL OPEN: $b" >&2; failed=1; }
done
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would close $n buckets, and a website that is served from one goes dark."
else echo "$n buckets closed. Members with a role on a bucket still get in, and so does anyone with a signed address that hasn't expired."; fi
)
