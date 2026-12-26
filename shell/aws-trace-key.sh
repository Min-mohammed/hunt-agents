(
# This only reads. It changes nothing
ACCOUNT='{{AWS_ACCOUNT}}' # the account to look in
KEY='{{AWS_KEY}}'        # the stolen key's ID. AKIA for a user. ASIA for a session, of a role or of a user
DAYS=30                  # how far to look back. CloudTrail's event history ends at 90
REGIONS=''               # empty means every region that is on. Or name them: 'us-east-1 eu-west-1'

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER='' AWS_RETRY_MODE=adaptive AWS_MAX_ATTEMPTS=10      # CloudTrail allows two requests a second
[[ $KEY =~ ^A[KS]IA[A-Z0-9]{12,}$ ]] || { echo "STOPPED. '$KEY' isn't the ID of an access key." >&2; exit 1; }
me=$(aws sts get-caller-identity --query Account --output text)
[ "$me" = "$ACCOUNT" ] || { echo "STOPPED. You're signed in to account $me, not $ACCOUNT." >&2; exit 1; }
[ -n "$REGIONS" ] || REGIONS=$(aws ec2 describe-regions --query 'Regions[].RegionName' --output text)
from=$(($(date +%s) - DAYS * 86400))
final="trace-$KEY.jsonl"; file=$(mktemp)      # an earlier trace stays until this one is complete
missed=''

# Each role that was taken with a key gives a new key. Follow those too
todo=$KEY; seen=''
while [ -n "$todo" ]; do
  key=${todo%% *}; todo=${todo#"$key"}; todo=${todo# }
  case " $seen " in *" $key "*) continue ;; esac
  seen="$seen $key"
  new=''
  for region in $REGIONS; do
    echo "reading $region for $key" >&2
    if events=$(aws cloudtrail lookup-events --region "$region" --start-time "$from" --lookup-attributes "AttributeKey=AccessKeyId,AttributeValue=$key" --query 'Events[].CloudTrailEvent' --output json); then
      rows=$(jq -c --arg key "$key" '.[]? | fromjson | {time: .eventTime, key: $key, event: .eventName, service: (.eventSource | split(".")[0]), region: .awsRegion, ip: .sourceIPAddress, agent: .userAgent,
        error: .errorCode, write: (.readOnly == false), type: .userIdentity.type, who: (.userIdentity | if .type == "AssumedRole" or .type == "FederatedUser" then .sessionContext.sessionIssuer.arn // .arn else .arn end), request: .requestParameters, role: .responseElements.assumedRoleUser.arn, new: .responseElements.credentials.accessKeyId}' <<< "$events")
      [ -z "$rows" ] || { echo "$rows" >> "$file"; new="$new $(jq -r '.new // empty' <<< "$rows" | sort -u | tr '\n' ' ')"; }
    else missed="$missed $region"; fi
  done
  todo="$todo$new"; todo=$(xargs <<< "$todo")
done

if [ -s "$file" ]; then
  if [ -n "$missed" ]; then final="trace-$KEY-incomplete.jsonl"; fi
  cat "$file" > "$final"
  jq -rs '
    def cut(n): tostring | if length > n then .[:n] + "..." else . end;
    sort_by(.time) |
    "\(length) events, from \(.[0].time) to \(.[-1].time)",
    "", "Where it came from",
    (group_by([.ip, .agent]) | sort_by(-length) | .[:15][] | "  \(length)  \(.[0].ip)  \(.[0].agent // "" | cut(90))"),
    "", "Whose they are",
    (map(select(.who)) | unique_by([.key, .who]) | if length == 0 then "  the events don\u0027t say" else .[] | "  \(.key)  \(.who)\(if .type == "AssumedRole" then ", cut the role" elif .type == "IAMUser" or .type == "FederatedUser" then ", cut the user" else ", which is \(.type)" end)" end),
    "", "Roles it took. Cut each one",
    ([.[] | select(.new)] | unique_by(.new) | if length == 0 then "  none" else .[] | "  \(.time)  \(.request.roleArn // .role // "a session of the same user, from \(.event)")  with key \(.new)" end),
    "", "What it changed",
    ([.[] | select(.write and .error == null and .new == null)] | if length == 0 then "  nothing that CloudTrail lists" else .[] | "  \(.time)  \(.region)  \(.service) \(.event)  \(.request | cut(160))" end),
    "", "What it tried most",
    (group_by([.service, .event, .error]) | sort_by(-length) | .[:25][] | "  \(length)  \(.[0].service) \(.[0].event)  \(.[0].error // "")")' "$file"
  echo; echo "All of it is in $PWD/$final"
elif [ -z "$missed" ]; then echo "No events for $KEY in the last $DAYS days. That doesn't clear it: the newest events can take several minutes to arrive, and reads of objects in S3 are never in this list."; fi
[ -z "$missed" ] || { echo "NOT READ:$(tr ' ' '\n' <<< "$missed" | sort -u | tr '\n' ' ')" >&2; exit 1; }
)
