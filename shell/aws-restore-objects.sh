(
RUN=no                       # no only shows. yes puts the older version on top. Nothing is ever deleted, so there is no undo to run
ACCOUNT='{{AWS_ACCOUNT}}'
BUCKET='{{AWS_BUCKET}}'
SINCE='2026-12-24T00:00:00Z' # everything that changed at or after this moment, in UTC, whoever changed it
PREFIX=''                    # only names that start with this. Empty means all of them

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER=''
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
case $RUN in no | yes) ;; *) stop "RUN has to be no or yes." ;; esac
[[ $SINCE =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]] || stop "SINCE has to look like 2026-12-24T00:00:00Z."
me=$(aws sts get-caller-identity --query Account --output text)
[ "$me" = "$ACCOUNT" ] || stop "You're signed in to account $me, not $ACCOUNT."
state=$(aws s3api get-bucket-versioning --bucket "$BUCKET" --expected-bucket-owner "$ACCOUNT" --query Status --output text) || stop "Bucket $BUCKET can't be read."
case $state in
  Enabled) ;;
  Suspended) stop "$BUCKET no longer keeps new versions, so putting one back could overwrite evidence. Turn versioning on again first." ;;
  *) stop "$BUCKET never kept versions, so the old contents have to come from a backup." ;;
esac
file="put-back-$BUCKET.txt"      # the versions that this script added, so that a second run knows them

# One line for each name: what is on top now, and the newest version from before SINCE
plan() {
  aws s3api list-object-versions --bucket "$BUCKET" --prefix "$PREFIX" --expected-bucket-owner "$ACCOUNT" --output json | jq -c --arg since "$SINCE" --slurpfile put <(cat "$file" 2> /dev/null || true) '
    ($put | map({key: .new, value: .old}) | from_entries) as $ours | ($since | fromdate) as $t | def at: .LastModified | sub("\\.[0-9]+"; "") | sub("\\+00:00$"; "Z") | fromdate;
    [(.Versions[]? | . + {gone: false}), (.DeleteMarkers[]? | . + {gone: true})] | group_by(.Key)[]
    | (map(select(.IsLatest))[0]) as $top | select($top != null and ($top | at) >= $t)
    | (map(select(at < $t)) | reverse | sort_by(at) | last) as $old      # S3 lists the newest first, also within one second
    | {key: $top.Key, now: (if $top.gone then "deleted" else "changed" end), at: $top.LastModified, old: (if $old == null or $old.gone then null else $old.VersionId end), size: $old.Size, etag: $old.ETag, same: ($old != null and $old.ETag == $top.ETag), done: ($old != null and ($ours[$top.VersionId] == $old.VersionId or ($old.gone and $top.gone)))}
    | select(.done | not) | if .same then .old = null else . end'
}
rows=$(plan)
gone="Objects whose versions were all deleted don't show here. Look for DeleteObject and DeleteObjects in the S3 data events, or compare with an inventory."
[ -n "$rows" ] || { echo "Nothing to put back in $BUCKET since $SINCE. $gone"; exit; }
jq -r 'if .old then "  \(.at)  \(.now)  \(.key)" elif .same then "  \(.at)  written again with the same contents, so check its redirect and content type yourself  \(.key)" else "  \(.at)  no older version, look at it yourself  \(.key)" end' <<< "$rows"
n=$(jq -s 'map(select(.old)) | length' <<< "$rows")
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would put back the older version of $n objects. $gone"; exit; fi
failed=0
while read -r row; do
  key=$(jq -r .key <<< "$row"); source="$BUCKET/$key?versionId=$(jq -r .old <<< "$row")"      # the AWS CLI encodes it itself
  if new=$(aws s3api copy-object --bucket "$BUCKET" --key "$key" --copy-source "$source" --expected-bucket-owner "$ACCOUNT" --expected-source-bucket-owner "$ACCOUNT" --output json) && size=$(aws s3api head-object --bucket "$BUCKET" --key "$key" --version-id "$(jq -r '.VersionId // "null"' <<< "$new")" --query ContentLength --output text) && [ "$size" = "$(jq -r .size <<< "$row")" ]; then
    echo "back: $key"
    jq -c --argjson new "$new" '{key, old, new: $new.VersionId}' <<< "$row" >> "$file"
    # A copy is private. If the old version was open to others by itself, and the bucket still allows that, open it again
    acl=$(aws s3api get-object-acl --bucket "$BUCKET" --key "$key" --version-id "$(jq -r .old <<< "$row")" --output json | jq -c '{Owner, Grants}') || acl='{}'
    if jq -e '.Owner.ID as $o | any(.Grants[]?; .Grantee.ID != $o)' <<< "$acl" > /dev/null; then aws s3api put-object-acl --bucket "$BUCKET" --key "$key" --access-control-policy "$acl" || echo "  it was shared before, and now it's private: $key"; fi
  else echo "FAILED: $key" >&2; failed=1; fi
done < <(jq -c 'select(.old)' <<< "$rows")
[ "$failed" = 0 ] || exit 1
echo "$n objects show their older version again. What the attacker put there is kept as an earlier version, for evidence. $gone"
)
