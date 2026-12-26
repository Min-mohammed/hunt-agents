(
# This only reads. It changes nothing
PROJECT='{{GCP_PROJECT}}'
ACCOUNT='{{GCP_ACCOUNT}}'    # the address of a person or a service account
DAYS=30                      # reads of data are only there if someone turned those logs on. Changes are always there, for 400 days

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1
[[ $ACCOUNT =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$ ]] || { echo "STOPPED. '$ACCOUNT' isn't an address." >&2; exit 1; }
final="trace-$ACCOUNT.jsonl"; file=$(mktemp)      # an earlier trace stays until this one is complete
since=$(jq -rn --argjson d "$DAYS" 'now - $d * 86400 | floor | todate')

# Whoever acts as another service account shows up under that name. Follow those too
todo=$ACCOUNT; seen=''
while [ -n "$todo" ]; do
  who=${todo%% *}; todo=${todo#"$who"}; todo=${todo# }
  case " $seen " in *" $who "*) continue ;; esac
  seen="$seen $who"
  echo "reading $who" >&2
  events=$(gcloud logging read "logName:\"cloudaudit.googleapis.com\" AND timestamp>=\"$since\" AND (protoPayload.authenticationInfo.principalEmail=\"$who\" OR protoPayload.authenticationInfo.serviceAccountDelegationInfo.firstPartyPrincipal.principalEmail=\"$who\")" --project "$PROJECT" --format json) || { echo "NOT READ: $who" >&2; exit 1; }
  rows=$(jq -c '.[] | .protoPayload as $p | {id: .insertId, time: .timestamp, who: $p.authenticationInfo.principalEmail, via: [$p.authenticationInfo.serviceAccountDelegationInfo[]?.firstPartyPrincipal.principalEmail], key: $p.authenticationInfo.serviceAccountKeyName, method: $p.methodName, service: $p.serviceName, what: $p.resourceName,
    ip: $p.requestMetadata.callerIp, agent: $p.requestMetadata.callerSuppliedUserAgent, error: (if ($p.status.code // 0) == 0 then null else ($p.status.message // "refused") end), write: (.logName | test("activity$")),
    became: (if ($p.methodName // "" | test("GenerateAccessToken|GenerateIdToken|SignJwt|SignBlob|CreateServiceAccountKey|UploadServiceAccountKey")) and ($p.status.code // 0) == 0 then .resource.labels.email_id else null end)}' <<< "$events")
  [ -z "$rows" ] || { echo "$rows" >> "$file"; todo="$todo $(jq -r --arg w "$who" '.became // empty, (if .who != $w then .who else empty end)' <<< "$rows" | sort -u | tr '\n' ' ')"; }
  todo=$(xargs <<< "$todo")
done
[ -s "$file" ] || { echo "No events for $ACCOUNT in the last $DAYS days. That doesn't clear it: reads of data are only logged where someone turned that on."; exit; }
sort -u "$file" > "$final"
jq -rs '
  def cut(n): tostring | if length > n then .[:n] + "..." else . end;
  sort_by(.time) |
  "\(length) events, from \(.[0].time) to \(.[-1].time)",
  "", "Where it came from",
  (group_by([.ip, .agent]) | sort_by(-length) | .[:15][] | "  \(length)  \(.[0].ip)  \(.[0].agent // "" | cut(90))"),
  "", "Keys that were used",
  ([.[].key | select(.)] | unique | if length == 0 then "  none" else .[] | "  \(split("/") | last)" end),
  "", "Service accounts it acted as, or put a key on. Cut each one",
  ([.[].became | select(.)] + [.[] | select(.via | length > 0) | .who] | unique | if length == 0 then "  none that is logged" else .[] | "  \(.)" end),
  "", "What it changed",
  ([.[] | select(.write and .error == null)] | if length == 0 then "  nothing" else .[] | "  \(.time)  \(.who)  \(.method)  \(.what | cut(140))" end),
  "", "What it tried most",
  (group_by([.service, .method, .error]) | sort_by(-length) | .[:25][] | "  \(length)  \(.[0].method)  \(.[0].error // "" | cut(80))")' "$final"
echo; echo "All of it is in $PWD/$final. This covers project $PROJECT only. Run it again for each project where one of these accounts has a role."
)
