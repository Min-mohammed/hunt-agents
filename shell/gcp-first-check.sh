(
# This only reads. It changes nothing, and there is nothing to fill in
DAYS=30        # how far to look back. Google keeps the log of changes for 400 days
PROJECTS=''    # empty means every project that you can see. Or name them: 'shop-prod shop-test'

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1
[ -n "$PROJECTS" ] || PROJECTS=$(gcloud projects list --format 'value(projectId)' | grep -v '^sys-' | tr '\n' ' ') || true      # sys- are the ones that Google makes for scripts in documents
[ -n "${PROJECTS// /}" ] || { echo "STOPPED. No project came back. Sign in with an account that can see your projects, or name them in PROJECTS." >&2; exit 1; }
since=$(jq -rn --argjson d "$DAYS" 'now - $d * 86400 | floor | todate'); most=1000
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
name='(?i)(^|[^a-z])(arte?x|antifox|scopeweaver)'
agent="$name|^norma/[0-9]|spa-api-recon"
does='(CreateServiceAccount|CreateServiceAccountKey|UploadServiceAccountKey|hmacKeys[.]create|ApiKeys[.]CreateKey|SetIamPolicy|setIamPermissions|instances[.]insert|instances[.]setMetadata|setCommonInstanceMetadata|DeleteSink|UpdateSink|CreateExclusion|UpdateExclusion|DeleteLog)$'
what="logName:\"cloudaudit.googleapis.com\" AND timestamp>=\"$since\" AND (protoPayload.requestMetadata.callerSuppliedUserAgent=~\"$agent\" OR protoPayload.resourceName=~\"$name\" OR protoPayload.authenticationInfo.principalEmail=~\"$name\" OR protoPayload.methodName=~\"$does\")"
one() {
  local rows
  if rows=$(gcloud logging read "$what" --project "$1" --limit "$most" --format json 2>> "$dir/errors"); then
    jq -c --arg project "$1" '.[] | .protoPayload as $p | {id: .insertId, time: .timestamp, project: $project, method: ($p.methodName // ""), who: ($p.authenticationInfo.principalEmail // "?"), ip: $p.requestMetadata.callerIp, agent: ($p.requestMetadata.callerSuppliedUserAgent // ""),
      what: ($p.response.email // $p.response.name // $p.resourceName // ""), error: (if ($p.status.code // 0) == 0 then null else ($p.status.message // "refused") end),
      gave: [($p.serviceData.policyDelta.bindingDeltas // [])[] | select(.action == "ADD") | "\(.role) to \(.member)"]}' <<< "$rows" > "$dir/$1.events"
    [ "$(jq length <<< "$rows")" -lt "$most" ] || echo "events in $1, older than the newest $most" >> "$dir/missed"
  else echo "the log of $1" >> "$dir/missed"; fi
  if rows=$(gcloud iam service-accounts list --project "$1" --format json 2>> "$dir/errors"); then jq -c --arg project "$1" '.[] | {project: $project, name: .email}' <<< "$rows" > "$dir/$1.accounts"
  else echo "the service accounts of $1" >> "$dir/missed"; fi
}
echo "Looking $DAYS days back in: $PROJECTS" >&2
n=0
for project in $PROJECTS; do
  echo "reading $project" >&2
  one "$project" & n=$((n + 1)); [ $((n % 4)) -ne 0 ] || wait
done
wait
cat "$dir"/*.events 2>/dev/null | sort -u > "$dir/all" || true
cat "$dir"/*.accounts > "$dir/now" 2>/dev/null || true
jq -rn --slurpfile e "$dir/all" --slurpfile t "$dir/now" '
  def cut(n): tostring | if length > n then .[:n] + "..." else . end;
  def named: tostring | test("(^|[^a-z])(arte?x|antifox|scopeweaver)"; "i");
  def agent: tostring | test("(^|[^a-z])(arte?x|antifox|scopeweaver)|^norma/[0-9]|spa-api-recon"; "i");
  def list(l): if (l | length) == 0 then "  nothing" else l[:40][], (if (l | length) > 40 then "  and \((l | length) - 40) more" else empty end) end;
  def line(what): "  \(.time[:19])  \(.project)  \(.method | split(".") | last) \(what | cut(120))  by \(.who)  from \(.ip // "?")\(if .error then "  refused" else "" end)";
  def short: split("/") | last;
  def did(r): $e | map(select(.method | test(r))) | sort_by(.time) | reverse;
  ($e | map(select((.agent | agent) or (.who | named) or (.what | named)))) as $hits | ($t | map(select(.name | named))) as $made
  | "", "1. ARTEX BY NAME",
  (if ($hits | length) + ($made | length) == 0 then "  nothing" else
    ($made[] | "  FOUND  service account \(.name)  in \(.project)"),
    ($hits | group_by([.method, .who, .agent, .what]) | .[:40][] | "  FOUND  \(length) x \(.[0].method | split(".") | last)  \(.[0].what | short | cut(60))  by \(.[0].who)  from \([.[].ip | select(.)] | unique | .[:3] | join(", "))  as \(.[0].agent | cut(60))") end),
  "", "2. NEW WAYS IN. Do you know each one? Ask whoever it names",
  list(did("(CreateServiceAccount|CreateServiceAccountKey|UploadServiceAccountKey|hmacKeys[.]create|ApiKeys[.]CreateKey)$") | map(select(.error == null) | line(.what | short))),
  "", "3. NEW RIGHTS",
  list(did("(?i)setIam(Policy|Permissions)$") | map(select(.error == null and (.gave | length > 0)) | line(.gave | join(", ")))),
  "", "4. LOGGING CHANGED",
  list(did("(DeleteSink|UpdateSink|CreateExclusion|UpdateExclusion|DeleteLog)$") | map(line(.what | short))),
  "", "5. WHO STARTED MACHINES OR CHANGED THEIR SETTINGS, AND FROM WHERE",
  list(did("(instances[.]insert|instances[.]setMetadata|setCommonInstanceMetadata)$") | group_by([.method, .who, .ip]) | sort_by(-length) | map("  \(length) x \(.[0].method | split(".") | last)  by \(.[0].who)  from \(.[0].ip // "?")  in \([.[].project] | unique | .[:4] | join(", "))  last \([.[].time] | max | .[:19])")),
  "", (if ($hits | length) + ($made | length) > 0 then "Something carries the name of ARTEX. Treat it as an attack until you know better, and go to the first 15 minutes." else "Nothing carries the name of ARTEX. That is no proof: whoever uses it can change every name. Read the lists 2 to 5." end)'
if [ -s "$dir/all" ]; then file="first-check-$(date -u +%Y%m%dT%H%M%SZ).jsonl"; cat "$dir/all" > "$file"; echo "Every event is in $PWD/$file"; fi
if [ -s "$dir/missed" ]; then echo; echo "NOT READ, so this part of the answer is missing:" >&2; sort -u "$dir/missed" | sed 's/^/  /' >&2; [ ! -s "$dir/errors" ] || { echo "  Google said: $(grep -v '^$' "$dir/errors" | sort -u | head -3 | cut -c1-300)" >&2; }; exit 1; fi
)
