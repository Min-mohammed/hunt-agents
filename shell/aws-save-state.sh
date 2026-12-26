(
# This only reads. It changes nothing
ACCOUNT='{{AWS_ACCOUNT}}'    # the account to copy the settings of
REGIONS=''                   # empty means every region that is on. Or name them: 'us-east-1 eu-west-1'

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
umask 077                    # the copy says who can do what. Nobody else on this computer should read it
export AWS_PAGER='' AWS_RETRY_MODE=adaptive AWS_MAX_ATTEMPTS=10
me=$(aws sts get-caller-identity --query Account --output text)
[ "$me" = "$ACCOUNT" ] || { echo "STOPPED. You're signed in to account $me, not $ACCOUNT." >&2; exit 1; }
[ -n "$REGIONS" ] || REGIONS=$(aws ec2 describe-regions --query 'Regions[].RegionName' --output text)
dir="aws-state-$ACCOUNT-$(date -u +%Y%m%dT%H%M%SZ)"; mkdir "$dir"
missed=''
save() { # name, then the call. Shows how it went, and goes on when you have no right to one of them
  local name=$1; shift
  if aws "$@" --output json > "$dir/$name.json" 2> "$dir/error"; then return; fi
  rm -f "$dir/$name.json"
  case $(cat "$dir/error") in *NoSuchBucketPolicy* | *NoSuchPublicAccessBlock* | *NoSuchEntity*GetLoginProfile*) return ;; esac      # there simply is none
  missed="$missed $name"; echo "  NOT READ: $name. $(grep -v '^$' "$dir/error" | tail -1 | cut -c1-160)" >&2
}

echo "reading users, roles and policies" >&2
save iam iam get-account-authorization-details
save account-aliases iam list-account-aliases
save identity-providers iam list-open-id-connect-providers
save saml-providers iam list-saml-providers
users=$(jq -r '.UserDetailList[]?.UserName' "$dir/iam.json" 2> /dev/null || true); total=$(wc -w <<< "$users" | tr -d ' '); i=0
[ "$total" = 0 ] || echo "reading the keys and passwords of $total users, with four calls for each" >&2
for user in $users; do
  save "keys-$user" iam list-access-keys --user-name "$user"
  save "service-keys-$user" iam list-service-specific-credentials --user-name "$user"      # such as a Bedrock key
  save "mfa-$user" iam list-mfa-devices --user-name "$user"
  save "password-$user" iam get-login-profile --user-name "$user"      # whether there is one and since when, never the password
  i=$((i + 1)); [ $((i % 50)) != 0 ] || echo "  $i of $total users" >&2
done
echo "reading buckets" >&2
save account-public s3control get-public-access-block --account-id "$ACCOUNT"
save buckets s3api list-buckets
for bucket in $(jq -r '.Buckets[]?.Name' "$dir/buckets.json" 2> /dev/null || true); do
  save "bucket-policy-$bucket" s3api get-bucket-policy --bucket "$bucket"
  save "bucket-public-$bucket" s3api get-public-access-block --bucket "$bucket"
  save "bucket-acl-$bucket" s3api get-bucket-acl --bucket "$bucket"
done
for region in $REGIONS; do
  echo "reading $region" >&2
  save "instances-$region" ec2 describe-instances --region "$region"
  save "security-groups-$region" ec2 describe-security-groups --region "$region"
  save "network-acls-$region" ec2 describe-network-acls --region "$region"
  save "snapshots-$region" ec2 describe-snapshots --owner-ids self --region "$region"
  save "key-pairs-$region" ec2 describe-key-pairs --region "$region"
  save "functions-$region" lambda list-functions --region "$region" --query 'Functions[].{Name: FunctionName, Role: Role, Changed: LastModified, Code: CodeSha256}'      # without the settings, which can hold secrets
  save "secrets-$region" secretsmanager list-secrets --region "$region"      # the names, never the values
  save "trails-$region" cloudtrail describe-trails --region "$region"
done
# Whether each trail is recording. A trail for all regions is in every list, so each is asked once, where it lives
for trail in $(cat "$dir"/trails-*.json 2> /dev/null | jq -rs '[.[].trailList[]?] | unique_by(.TrailARN)[] | .HomeRegion + "," + .TrailARN' || true); do
  owner=${trail#*:*:*:*:}      # an organization's trail can have the same name as your own
  save "trail-status-${trail%%,*}-${owner%%:*}-${trail##*/}" cloudtrail get-trail-status --region "${trail%%,*}" --name "${trail#*,}" --query '{IsLogging: IsLogging, Started: StartLoggingTime, Stopped: StopLoggingTime}'
done
rm -f "$dir/error"
( cd "$dir" && { sha256sum -- *.json 2> /dev/null || shasum -a 256 -- *.json; } > hashes.txt )
echo "$(jq '.UserDetailList | length' "$dir/iam.json" 2> /dev/null || echo '?') users and $(jq '.RoleDetailList | length' "$dir/iam.json" 2> /dev/null || echo '?') roles. $(find "$dir" -name '*.json' | wc -l | tr -d ' ') files are in $PWD/$dir"
[ -z "$missed" ] || { echo "NOT COMPLETE. Not read:$missed" >&2; exit 1; }
echo "Copy the folder out of this account now."
)
