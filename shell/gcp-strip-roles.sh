(
RUN=no                       # no only shows. yes takes the roles away. undo gives them back
WHO='everyone'               # everyone, or one member: user:name@example.com, group:..., serviceAccount:...
PROJECT='{{GCP_PROJECT}}'

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
[[ $WHO =~ ^(everyone|(user|group|serviceAccount|domain|principal|principalSet):.+|allUsers|allAuthenticatedUsers)$ ]] || stop "WHO has to be everyone, or a member with its kind in front, like user:name@example.com."
[ -z "$(gcloud config get-value auth/impersonate_service_account 2> /dev/null)" ] || stop "gcloud acts as a service account for you. Run this as yourself: gcloud config unset auth/impersonate_service_account"
number=$(gcloud projects describe "$PROJECT" --format 'value(projectNumber)') || stop "Project $PROJECT can't be read."
account=$(gcloud config get-value account 2> /dev/null)
case $account in *.gserviceaccount.com) me="serviceAccount:$account" ;; *) me="user:$account" ;; esac
[ "$WHO" != "$me" ] || stop "$me is you."
file="removed-roles-$PROJECT.json"
read_policy() { gcloud projects get-iam-policy "$PROJECT" --format json; }
policy=$(read_policy)

if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of what was taken away."
  jq -e --arg who "$WHO" 'any(.[]; $who == "everyone" or .member == $who)' "$file" > /dev/null || stop "Nothing was taken away from $WHO."
  new=$(jq --slurpfile gone "$file" --arg who "$WHO" 'reduce ($gone[0][] | select(($who == "everyone" or .member == $who) and (.member | startswith("deleted:") | not))) as $g (.;
    if any(.bindings[]; .role == $g.role and .condition == $g.condition) then .bindings |= map(if .role == $g.role and .condition == $g.condition then .members |= (. + [$g.member] | unique) else . end)
    else .bindings += [{role: $g.role, members: [$g.member]} + (if $g.condition then {condition: $g.condition} else {} end)] end)
    | if any(.bindings[]; .condition) then .version = 3 else . end' <<< "$policy")
  change=$(mktemp); echo "$new" > "$change"
  gcloud projects set-iam-policy "$PROJECT" "$change" --format json > /dev/null || stop "Google refused it, for the reason above. If a member no longer exists, take it out of $PWD/$file and run this again. An owner from outside your organization has to be invited in the console."
  jq -r '.[] | select(.member | startswith("deleted:")) | "  not given back, because the account no longer exists: \(.member)  \(.role)"' "$file"
  jq --arg who "$WHO" 'if $who == "everyone" then [] else map(select(.member != $who)) end' "$file" > "$change"; cat "$change" > "$file"
  echo "The roles are back. Check $PWD/$file.all for members that shouldn't have had one."
  exit
fi

# What stays: you, and Google's own agents for this project, in the roles made for them
plan=$(jq --arg who "$WHO" --arg me "$me" --arg n "$number" '
  def agent($role): . == "serviceAccount:\($n)@cloudservices.gserviceaccount.com" or (startswith("serviceAccount:service-\($n)@") and ($role | test("[sS]erviceAgent$")));
  [.bindings[]? | . as $b | .members[] | {role: $b.role, condition: $b.condition, member: ., go: (if $who == "everyone" then (. != $me and (agent($b.role) | not)) else . == $who end)}]' <<< "$policy")
jq -r 'group_by(.member)[] | "  \(if any(.[]; .go) then "GOES " else "stays" end) \(.[0].member)  \(map(.role | ltrimstr("roles/")) | join(", "))"' <<< "$plan"
if above=$(gcloud projects get-ancestors-iam-policy "$PROJECT" --format json 2> /dev/null); then
  jq -r --arg who "$WHO" --arg me "$me" '.[] | select(.type != "project") | . as $a | .policy.bindings[]? | .role as $r | .members[] | select(. != $me and ($who == "everyone" or . == $who)) | "  FROM ABOVE, not touched: \(.)  \($r | ltrimstr("roles/")), given on \($a.type) \($a.id)"' <<< "$above"
else echo "  The roles given on folders and the organization can't be read with your account. They reach this project too."; fi
n=$(jq 'map(select(.go)) | length' <<< "$plan")
[ "$n" -gt 0 ] || { echo "There is nothing to take away in $PROJECT."; exit; }
jq -e --arg me "$me" 'any(.[]; .member == $me and .role == "roles/owner" and .condition == null)' <<< "$plan" > /dev/null || stop "$me has to be an owner of $PROJECT, given on the project itself. Otherwise nobody could undo this."
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would take away $n roles in $PROJECT."; exit; fi

if [ -s "$file" ]; then before=$(cat "$file"); else before='[]'; fi
gone=$(jq --argjson before "$before" '$before + map(select(.go) | del(.go)) | unique' <<< "$plan")
echo "$gone" > "$file"; echo "$gone" > "$file.all"
change=$(mktemp)
jq --argjson plan "$plan" '.bindings |= (map(. as $b | .members |= map(. as $m | select(any($plan[]; .go and .member == $m and .role == $b.role and .condition == $b.condition) | not))) | map(select(.members | length > 0)))' <<< "$policy" > "$change"
# The policy carries a stamp. If someone changed the roles since we read them, Google refuses this, and you run it again
gcloud projects set-iam-policy "$PROJECT" "$change" --format json > /dev/null || { echo "NOT CHANGED. Run it again." >&2; exit 1; }
left=$(read_policy | jq -r --argjson gone "$(jq 'map(select(.go))' <<< "$plan")" '[.bindings[]? | . as $b | .members[] | . as $m | select(any($gone[]; .member == $m and .role == $b.role and .condition == $b.condition))] | unique | join(" ")')
[ -z "$left" ] || { echo "STILL THERE: $left. Someone is putting roles back. Run it again." >&2; exit 1; }
echo "$n roles are gone. It takes about 2 minutes to work everywhere, and can take 7 or more. The record for undo is $PWD/$file"
)
