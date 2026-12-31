(
# This only reads. It changes nothing, and there is nothing to fill in
DAYS=30       # how far to look back. CloudTrail's event history ends at 90
REGIONS=''    # empty means every region that is on. Or name them: 'us-east-1 eu-west-1'

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER='' AWS_RETRY_MODE=adaptive AWS_MAX_ATTEMPTS=10      # CloudTrail allows two requests a second
read -r account me < <(aws sts get-caller-identity --query '[Account,Arn]' --output text) || true
[ -n "${me:-}" ] || { echo "STOPPED. AWS doesn't say who you are. Sign in again, and paste it again." >&2; exit 1; }
# users, keys and roles are the same in every region, and AWS keeps their log in one of them
case $me in arn:aws-us-gov:*) home=us-gov-west-1 ;; arn:aws-cn:*) home=cn-north-1 ;; *) home=us-east-1 ;; esac
[ -n "$REGIONS" ] || REGIONS=$(aws ec2 describe-regions --region "$home" --query 'Regions[].RegionName' --output text)
from=$(($(date +%s) - DAYS * 86400)); most=500
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
people='CreateUser CreateAccessKey CreateLoginProfile UpdateLoginProfile CreateRole UpdateAssumeRolePolicy AttachUserPolicy AttachRolePolicy PutUserPolicy PutRolePolicy AddUserToGroup CreateServiceSpecificCredential'
things='GetCallerIdentity RunInstances ImportKeyPair CreateKeyPair CreateSecurityGroup AuthorizeSecurityGroupIngress CreateFunction20150331 SendCommand StopLogging DeleteTrail'
missed() { echo "$*" >> "$dir/missed"; }
look() {      # the newest events of one name in one region
  local rows
  rows=$(aws cloudtrail lookup-events --region "$1" --start-time "$from" --lookup-attributes "AttributeKey=EventName,AttributeValue=$2" --max-items "$most" --query 'Events[].CloudTrailEvent' --output json 2>> "$dir/errors") || { missed "$2 in $1"; return 0; }
  jq -c '.[]? | fromjson' <<< "$rows" >> "$dir/$1.events"
  [ "$(jq 'length' <<< "$rows")" -lt "$most" ] || missed "$2 in $1, older than the newest $most"
}
have() {      # what is there now: region, kind, and a list of [name, made]
  local kind=$1 region=$2 rows; shift 2
  rows=$(aws "$@" --region "$region" --output json 2>> "$dir/errors") || { missed "the list of ${kind}s in $region"; return 0; }
  jq -c --arg kind "$kind" --arg region "$region" '.[]? | {kind: $kind, region: $region, name: (.[0] // "" | tostring), made: (.[1] // "" | tostring), id: (.[2] // "" | tostring)}' <<< "$rows" >> "$dir/$region.things"
}
one() {
  local e
  for e in $things; do look "$1" "$e"; done
  have 'key pair' "$1" ec2 describe-key-pairs --query 'KeyPairs[].[KeyName,CreateTime]'
  have 'security group' "$1" ec2 describe-security-groups --query 'SecurityGroups[].[GroupName,null,GroupId]'
  have machine "$1" ec2 describe-instances --query "Reservations[].Instances[].[Tags[?Key=='Name'].Value|[0],LaunchTime,InstanceId]"
  have function "$1" lambda list-functions --query 'Functions[].[FunctionName,LastModified]'
}
echo "Looking in account $account, $DAYS days back, as $me. This takes a few minutes." >&2
for e in $people; do look "$home" "$e"; done
have user "$home" iam list-users --query 'Users[].[UserName,CreateDate,Arn]'
have role "$home" iam list-roles --query 'Roles[].[RoleName,CreateDate,Arn]'
n=0
for region in $REGIONS; do
  echo "reading $region" >&2
  one "$region" & n=$((n + 1)); [ $((n % 4)) -ne 0 ] || wait
done
wait
cat "$dir"/*.events 2>/dev/null | jq -c '{time: .eventTime, event: .eventName, region: .awsRegion, ip: .sourceIPAddress, agent: .userAgent, error: .errorCode, who: (.userIdentity.arn // .userIdentity.invokedBy // .userIdentity.type // "?"), request: .requestParameters,
  target: ((.requestParameters // {}) | [.userName, .roleName, .groupName, .functionName, .keyName, .policyArn, .documentName, .name] | map(select(type == "string") | split("/") | last) | join(", "))}' | sort -u > "$dir/all" || true
cat "$dir"/*.things > "$dir/now" 2>/dev/null || true
touch "$dir/all" "$dir/now"
jq -rn --slurpfile e "$dir/all" --slurpfile t "$dir/now" --argjson from "$from" '
  def cut(n): tostring | if length > n then .[:n] + "..." else . end;
  def named: tostring | test("(^|[^a-z])(arte?x|antifox|scopeweaver)"; "i");
  def agent: tostring | test("(^|[^a-z])(arte?x|antifox|scopeweaver)|^norma/[0-9]|spa-api-recon"; "i");
  def list(l): if (l | length) == 0 then "  nothing" else l[:40][], (if (l | length) > 40 then "  and \((l | length) - 40) more" else empty end) end;
  def line: "  \(.time)  \(.event)\(if .target != "" then " \(.target)" else "" end)  by \(.who | cut(90))  from \(.ip // "?")\(if .error then "  refused: \(.error)" else "" end)";
  ($e | map(select((.agent // "" | agent) or (.who // "" | named) or (.request // {} | [.. | strings] | any(named)))) | sort_by(.time)) as $hits
  | ($t | map(select((.name | named) or (.id | named))) | unique) as $made
  | "", "1. ARTEX BY NAME",
  (if ($hits | length) + ($made | length) == 0 then "  nothing" else
    ($made[] | .name as $n | "  FOUND  \(.kind) \($n)\(if .id == "" or (.id | endswith($n)) then "" else " \(.id)" end)  in \(.region)  made \(.made[:19])"),
    ($hits | group_by([.event, .who, .agent]) | .[:40][] | "  FOUND  \(length) x \(.[0].event)  by \(.[0].who | cut(90))  from \([.[].ip] | unique | .[:3] | join(", "))  as \(.[0].agent // "" | cut(60))") end),
  "", "2. NEW WAYS IN. Do you know each one? Ask whoever it names",
  list($e | map(select(.error == null and (.event | test("^(CreateUser|CreateAccessKey|CreateLoginProfile|UpdateLoginProfile|CreateRole|UpdateAssumeRolePolicy|CreateServiceSpecificCredential|ImportKeyPair|CreateKeyPair)$")))) | sort_by(.time) | reverse | map(line)),
  "", "3. NEW RIGHTS",
  list($e | map(select(.error == null and (.event | test("^(AttachUserPolicy|AttachRolePolicy|PutUserPolicy|PutRolePolicy|AddUserToGroup|AuthorizeSecurityGroupIngress)$")))) | sort_by(.time) | reverse | map(line)),
  "", "4. LOGGING SWITCHED OFF",
  list($e | map(select(.event | test("^(StopLogging|DeleteTrail)$"))) | sort_by(.time) | map(line)),
  "", "5. WHO STARTED MACHINES OR SENT THEM COMMANDS, AND FROM WHERE",
  list($e | map(select(.event | test("^(RunInstances|SendCommand)$"))) | group_by([.event, .who, .ip]) | sort_by(-length) | map("  \(length) x \(.[0].event)  by \(.[0].who | cut(90))  from \(.[0].ip // "?")  last \([.[].time] | max)\(if all(.error) then "  all refused" else "" end)")),
  "", (if ($hits | length) + ($made | length) > 0 then "Something carries the name of ARTEX. Treat it as an attack until you know better, and go to the first 15 minutes." else "Nothing carries the name of ARTEX. That is no proof: whoever uses it can change every name. Read the lists 2 to 5." end)'
if [ -s "$dir/all" ]; then file="first-check-$account.jsonl"; cat "$dir/all" > "$file"; echo "Every event is in $PWD/$file"; fi
if [ -s "$dir/missed" ]; then echo; echo "NOT READ, so this part of the answer is missing:" >&2; sort -u "$dir/missed" | sed 's/^/  /' >&2; [ ! -s "$dir/errors" ] || { echo "  AWS said: $(grep -v '^$' "$dir/errors" | sort -u | head -3 | cut -c1-300)" >&2; }; exit 1; fi
)
