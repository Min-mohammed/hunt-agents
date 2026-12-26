(
# This only reads. It changes nothing
PROJECT='{{GCP_PROJECT}}'    # the project to copy the settings of

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
umask 077                    # the copy says who can do what. Nobody else on this computer should read it
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
gcloud projects describe "$PROJECT" --format 'value(projectId)' > /dev/null || { echo "STOPPED. Project $PROJECT can't be read." >&2; exit 1; }
dir="gcp-state-$PROJECT-$(date -u +%Y%m%dT%H%M%SZ)"; mkdir "$dir"
missed=''
save() { # name, then the call. Goes on when you have no right to one of them
  local name=$1; shift
  echo "reading $name" >&2
  if gcloud "$@" --format json > "$dir/$name.json" 2> "$dir/error"; then
    # gcloud ends well when it can't reach a zone, and only warns. What it did read stays
    if grep -q 'did not succeed' "$dir/error"; then missed="$missed $name(partly)"; echo "  ONLY PARTLY READ: $name. $(grep -v '^$' "$dir/error" | tr '\n' ' ' | cut -c1-400)" >&2; fi
    return
  fi
  rm -f "$dir/$name.json"
  missed="$missed $name"; echo "  NOT READ: $name. $(grep -v '^$' "$dir/error" | head -1 | cut -c1-160)" >&2
}

save roles projects get-iam-policy "$PROJECT"
save roles-from-above projects get-ancestors-iam-policy "$PROJECT"
save service-accounts iam service-accounts list
for account in $(jq -r '.[]?.email' "$dir/service-accounts.json" 2> /dev/null || true); do
  save "keys-$account" iam service-accounts keys list --iam-account "$account" --managed-by user      # Google changes its own keys by itself
  save "roles-on-$account" iam service-accounts get-iam-policy "$account"
done
save project compute project-info describe      # with the SSH keys and scripts that every machine gets
save machines compute instances list
save own-roles iam roles list --project "$PROJECT"
for role in $(jq -r '.[]?.name | split("/") | last' "$dir/own-roles.json" 2> /dev/null || true); do save "own-role-$role" iam roles describe "$role" --project "$PROJECT"; done      # the list leaves out what a role may do
save firewall compute firewall-rules list
save buckets storage buckets list
for bucket in $(jq -r '.[]?.name' "$dir/buckets.json" 2> /dev/null || true); do save "bucket-roles-$bucket" storage buckets get-iam-policy "gs://$bucket"; done
save storage-keys storage hmac list
save secrets secrets list            # the names, never the values
save api-keys services api-keys list
save log-exports logging sinks list
rm -f "$dir/error"
( cd "$dir" && { sha256sum -- *.json 2> /dev/null || shasum -a 256 -- *.json; } > hashes.txt )
echo "$(jq '[.bindings[]?.members[]] | unique | length' "$dir/roles.json" 2> /dev/null || echo '?') members with a role, $(jq length "$dir/service-accounts.json" 2> /dev/null || echo '?') service accounts. $(find "$dir" -name '*.json' | wc -l | tr -d ' ') files are in $PWD/$dir"
[ -z "$missed" ] || { echo "NOT COMPLETE. An interface that is off in this project counts too. Not read:$missed" >&2; exit 1; }
echo "Copy the folder out of this project now."
)
