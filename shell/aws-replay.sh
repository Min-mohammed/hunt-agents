(
# This only reads. Start it BEFORE the cut, and leave it running
FILE=canary.json             # the credentials to try, saved before the cut
TRY='s3api list-buckets'     # something they may do today. It has to begin with list, describe, get or head
REGION='{{AWS_REGION}}'
MINUTES=50                   # how long to go on. A session lives for an hour, unless you asked for more
EVERY=30                     # seconds between two tries

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER='' AWS_MAX_ATTEMPTS=1 AWS_EC2_METADATA_DISABLED=true
stop() { echo "STOPPED. $*" >&2; exit 1; }
[[ $TRY =~ ^[a-z0-9-]+\ (list|describe|get|head)-[a-z0-9-]+(\ [A-Za-z0-9_:/.,=-]+)*$ ]] || stop "TRY has to be one call that only reads, like 's3api list-buckets'."
[ "$TRY" != 'sts get-caller-identity' ] || stop "AWS answers that one even when everything is refused, so it proves nothing. Choose another."
[ -s "$FILE" ] || stop "There is no $FILE here."
keys=$(jq -er '(.Credentials // .) | .AccessKeyId + " " + .SecretAccessKey + " " + (.SessionToken // .Token // "")' "$FILE") || stop "$FILE doesn't hold credentials."
read -r id secret token <<< "$keys"
[[ $id =~ ^A[KS]IA ]] || stop "$FILE doesn't hold credentials."
unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_CONTAINER_CREDENTIALS_FULL_URI AWS_CONTAINER_CREDENTIALS_RELATIVE_URI
export AWS_ACCESS_KEY_ID=$id AWS_SECRET_ACCESS_KEY=$secret AWS_SESSION_TOKEN=$token AWS_REGION=$REGION
[ -n "$token" ] || unset AWS_SESSION_TOKEN
try() { # allowed, refused, expired or unclear
  local out
  # shellcheck disable=SC2086
  if out=$(aws $TRY 2>&1 > /dev/null); then echo allowed; return; fi
  case $out in
    *ExpiredToken* | *RequestExpired*) echo expired ;;
    *AccessDenied* | *UnauthorizedOperation* | *InvalidClientTokenId* | *InvalidAccessKeyId* | *UnrecognizedClient* | *AuthFailure* | *NotAuthorized* | *Forbidden*) echo refused ;;
    *) echo "unclear: $(grep -v '^$' <<< "$out" | tail -1 | cut -c1-140)" ;;
  esac
}
first=$(try)
[ "$first" = allowed ] || stop "It isn't allowed now: $first. If you haven't cut yet, choose a call that works today. A refusal proves nothing if it was refused before."
echo "$(date -u +%T)  allowed. Now make the cut, and watch this window."
last=$(date -u +%T); since=''; end=$(($(date +%s) + MINUTES * 60))
while [ "$(date +%s)" -lt "$end" ]; do
  sleep "$EVERY"
  now=$(date -u +%T); r=$(try)
  case $r in
    allowed) echo "$now  STILL ALLOWED"; last=$now; since='' ;;
    refused) echo "$now  refused"; since=${since:-$now} ;;
    expired) echo "$now  the credentials have expired. From here on, a refusal proves nothing"; break ;;
    *) echo "$now  $r"; since='' ;;
  esac
done
if [ -n "$since" ]; then echo "Allowed for the last time at $last UTC, refused every time since $since. Now delete $FILE."
else echo "NOT PROVEN. It was never refused for good. Last allowed at $last UTC." >&2; exit 1; fi
)
