(
# This only reads. Start it BEFORE the cut, and leave it running
FILE=canary.token            # the access token to try, saved before the cut
TRY='https://cloudresourcemanager.googleapis.com/v1/projects/{{GCP_PROJECT}}'    # an address that the token may read today
EVERY=30                     # seconds between two tries

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
stop() { echo "STOPPED. $*" >&2; exit 1; }
[[ $TRY =~ ^https://[a-z0-9.-]+\.googleapis\.com/ ]] || stop "TRY has to be an address at googleapis.com. The token must not go anywhere else."
[ -s "$FILE" ] || stop "There is no $FILE here."
token=$(tr -d '[:space:]' < "$FILE"); [[ $token =~ ^[A-Za-z0-9._~+/=-]+$ ]] || stop "$FILE doesn't hold a token."
# A token that has run out is refused anyway, and that proves nothing. So ask Google how long this one has, and stop before that.
# The token goes in through a pipe, so that it isn't in the list of running programs
left=$(printf 'data-urlencode = "access_token=%s"\n' "$token" | curl -s --max-time 20 -K - https://oauth2.googleapis.com/tokeninfo | jq -r '.expires_in // 0' 2> /dev/null || echo 0)
[[ $left =~ ^[0-9]+$ ]] || left=0
[ "$left" -gt 300 ] || stop "Google says that this token has $left seconds left. Save a new one before the cut."
end=$(($(date +%s) + left - 120))
echo "The token has $((left / 60)) minutes left."
try() { printf 'header = "Authorization: Bearer %s"\n' "$token" | curl -s -o /dev/null -w '%{http_code}' --max-time 20 -K - "$TRY" || true; }
first=$(try)
[ "$first" = 200 ] || stop "It isn't allowed now. The answer was $first. If you haven't cut yet, choose an address that works today. A refusal proves nothing if it was refused before."
echo "$(date -u +%T)  allowed. Now make the cut, and watch this window."
last=$(date -u +%T); since=''
while [ "$(date +%s)" -lt "$end" ]; do
  sleep "$EVERY"
  now=$(date -u +%T); r=$(try)
  case $r in
    200) echo "$now  STILL ALLOWED"; last=$now; since='' ;;
    401 | 403) echo "$now  refused ($r)"; since=${since:-$now} ;;
    *) echo "$now  unclear, the answer was $r"; since='' ;;
  esac
done
if [ -n "$since" ]; then echo "Allowed for the last time at $last UTC, refused every time since $since. The token runs out in two minutes, so this stops here. Now delete $FILE."
else echo "NOT PROVEN. It was never refused for good. Last allowed at $last UTC." >&2; exit 1; fi
)
