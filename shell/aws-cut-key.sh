(
RUN=no                       # no only shows. yes cuts the user off. undo gives everything back except the stolen key
ACCOUNT='{{AWS_ACCOUNT}}'    # the account the key belongs to
KEY='{{AWS_KEY}}'            # the stolen key's ID. It starts with AKIA
NAME=''                      # the user's name. Only needed if all you have is a session of theirs, whose key starts with ASIA
ALSO_OFF=''                  # for undo: IDs of other keys that stay off, with spaces between. Any that the attacker made

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER=''
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
me=$(aws sts get-caller-identity --output json)
[ "$(jq -r .Account <<< "$me")" = "$ACCOUNT" ] || stop "You're signed in to account $(jq -r .Account <<< "$me"), not $ACCOUNT."
case "$KEY $NAME" in "ASIA"*" ") stop "Keys that start with ASIA are temporary. Most belong to a role, so cut that role instead. If the trace says that it's a user's session, put the user's name in NAME." ;; esac

user=$NAME
[ -n "$user" ] || user=$(aws iam get-access-key-last-used --access-key-id "$KEY" --query UserName --output text) || stop "AWS doesn't know $KEY in this account."
arn=$(aws iam get-user --user-name "$user" --query User.Arn --output text) || stop "This belongs to '$user', which isn't an IAM user. Only the root user can switch off a root key."
[ "$arn" != "$(jq -r .Arn <<< "$me")" ] || stop "$user is your own user."

file="before-user-$user.json"
keys()     { aws iam list-access-keys --user-name "$user" --query 'AccessKeyMetadata[].{id: AccessKeyId, status: Status, made: CreateDate}' --output json; }
specific() { aws iam list-service-specific-credentials --user-name "$user" --query 'ServiceSpecificCredentials[].{id: ServiceSpecificCredentialId, status: Status, service: ServiceName, made: CreateDate}' --output json; }
now=$(jq -n --argjson keys "$(keys)" --argjson specific "$(specific)" '{keys: $keys, specific: ($specific // [])}')
echo "User $arn"
jq -r '.keys[] | "  access key \(.id)  \(.status), made \(.made)"' <<< "$now"
jq -r '.specific[] | "  \(.service) credential \(.id)  \(.status), made \(.made)"' <<< "$now"

if [ "$RUN" = no ]; then
  echo "Practice run. With RUN=yes all of these go off, and $user is denied everything, also in sessions that are open now."
  exit
fi

failed=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:3} ${*: -1}" >&2; failed=1; }; }
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of what $user had."
  for id in $(jq -r --arg off "$KEY $ALSO_OFF" '($off | split(" ")) as $off | .keys[] | select(.status == "Active") | .id | select(. as $id | $off | index($id) | not)' "$file"); do try aws iam update-access-key --user-name "$user" --status Active --access-key-id "$id"; done
  for id in $(jq -r --arg off "$ALSO_OFF" '($off | split(" ")) as $off | .specific[] | select(.status == "Active") | .id | select(. as $id | $off | index($id) | not)' "$file"); do try aws iam update-service-specific-credential --user-name "$user" --status Active --service-specific-credential-id "$id"; done
  try aws iam delete-user-policy --user-name "$user" --policy-name IR-Contain
  [ "$failed" = 0 ] || exit 1
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  echo "$user is back. $KEY stays off, because someone else has a copy. Delete it when the investigation is over."
  exit
fi

[ -s "$file" ] || echo "$now" > "$file"      # a second run doesn't overwrite what was there first
# The deny comes first. Otherwise the user can make a new key while you switch off the old one
try aws iam put-user-policy --user-name "$user" --policy-name IR-Contain --policy-document '{"Version": "2012-10-17", "Statement": [{"Effect": "Deny", "Action": "*", "Resource": "*"}]}'
now=$(jq -n --argjson keys "$(keys)" --argjson specific "$(specific)" '{keys: $keys, specific: ($specific // [])}')
for id in $(jq -r '.keys[] | select(.status == "Active") | .id' <<< "$now"); do try aws iam update-access-key --user-name "$user" --status Inactive --access-key-id "$id"; done
for id in $(jq -r '.specific[] | select(.status == "Active") | .id' <<< "$now"); do try aws iam update-service-specific-credential --user-name "$user" --status Inactive --service-specific-credential-id "$id"; done

all_off() { left="its keys can't be read"; left=$(jq -rn --argjson keys "$(keys)" --argjson specific "$(specific)" '$keys + ($specific // []) | map(select(.status == "Active") | .id) | join(" ")') && [ -z "$left" ]; }
denied() { aws iam get-user-policy --user-name "$user" --policy-name IR-Contain > /dev/null 2>&1; }
again all_off || { echo "STILL ON: $left" >&2; failed=1; }
again denied || { echo "THE DENIAL IS GONE. Someone else may have taken it away. Freeze the account from above instead." >&2; failed=1; }
[ "$failed" = 0 ] || { echo "Not finished. Run it again, and look at the lines above." >&2; exit 1; }
echo "$user is cut off. The record for undo is $PWD/$file"
echo "Run this script again in 10 minutes. AWS can go on accepting an old key for that long, and anything made in the meantime shows up then."
)
