(
RUN=no                       # no only shows. yes cuts the user off. undo gives everything back except the stolen key
ACCOUNT='{{AWS_ACCOUNT}}'    # the account the key belongs to
KEY='{{AWS_KEY}}'            # the stolen key's ID. It starts with AKIA
NAME=''                      # the user's name. Only needed if all you have is a session of theirs, whose key starts with ASIA
ALSO_OFF=''                  # for undo: IDs of other keys that stay off, with spaces between. Any that the attacker made
CHECKED=no                   # for undo: yes says that you dealt with the password, SSH keys and certificates that the script names

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER=''
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
case $CHECKED in no | yes) ;; *) stop "CHECKED has to be no or yes." ;; esac
me=$(aws sts get-caller-identity --output json)
[ "$(jq -r .Account <<< "$me")" = "$ACCOUNT" ] || stop "You're signed in to account $(jq -r .Account <<< "$me"), not $ACCOUNT."
case "$KEY $NAME" in "ASIA"*" ") stop "Keys that start with ASIA are temporary. Most belong to a role, so cut that role instead. If the trace says that it's a user's session, put the user's name in NAME." ;; esac

# The time comes from Amazon. If the clock of your computer is slow, a rule with its time would let the newest stolen session through
clock() {
  local t; t=$(curl -sI -m 10 "${AWS_ENDPOINT_URL:-https://sts.amazonaws.com}" | tr -d '\r' | sed -n 's/^[Dd]ate: //p') || t=''
  [ -n "$t" ] || echo "Amazon's clock can't be reached, so this goes by the clock of your computer. Check that it's right." >&2
  jq -rn --arg t "$t" --argjson plus "$1" '(if $t == "" then now | floor else $t | strptime("%a, %d %b %Y %H:%M:%S GMT") | mktime end) + $plus | todate'
}
user=$NAME
[ -n "$user" ] || user=$(aws iam get-access-key-last-used --access-key-id "$KEY" --query UserName --output text) || stop "AWS doesn't know $KEY in this account."
arn=$(aws iam get-user --user-name "$user" --query User.Arn --output text) || stop "This belongs to '$user', which isn't an IAM user. A root key is switched off by the root user. In a member account, the management account can delete it, if centralized root access is on."
[ "$arn" != "$(jq -r .Arn <<< "$me")" ] || stop "$user is your own user."

file="before-user-$user.json"
keys()     { aws iam list-access-keys --user-name "$user" --query 'AccessKeyMetadata[].{id: AccessKeyId, status: Status, made: CreateDate}' --output json; }
specific() { aws iam list-service-specific-credentials --user-name "$user" --query 'ServiceSpecificCredentials[].{id: ServiceSpecificCredentialId, status: Status, service: ServiceName, made: CreateDate}' --output json; }
# What else the user can sign in with. The script denies these everything, and leaves them where they are
more() {
  local t
  if t=$(aws iam get-login-profile --user-name "$user" --query LoginProfile.CreateDate --output text 2>&1); then echo "  a console password, first set $t"
  elif [[ $t != *NoSuchEntity* ]]; then echo "  a console password? AWS didn't say"; fi
  aws iam list-ssh-public-keys --user-name "$user" --query "SSHPublicKeys[?Status=='Active'].['  SSH key', SSHPublicKeyId, 'uploaded', UploadDate]" --output text 2> /dev/null || echo "  SSH keys? AWS didn't say"
  aws iam list-signing-certificates --user-name "$user" --query "Certificates[?Status=='Active'].['  signing certificate', CertificateId, 'uploaded', UploadDate]" --output text 2> /dev/null || echo "  signing certificates? AWS didn't say"
}
more=$(more | tr '\t' ' ')
now=$(jq -n --argjson keys "$(keys)" --argjson specific "$(specific)" --arg more "$more" '{keys: $keys, specific: ($specific // []), more: $more}')
echo "User $arn"
jq -r '.keys[] | "  access key \(.id)  \(.status), made \(.made)"' <<< "$now"
jq -r '.specific[] | "  \(.service) credential \(.id)  \(.status), made \(.made)"' <<< "$now"
[ -z "$more" ] || echo "$more"

if [ "$RUN" = no ]; then
  echo "Practice run. With RUN=yes these keys and credentials go off, and $user is denied everything, also in sessions that are open now."
  [ -z "$more" ] || echo "A password, an SSH key or a certificate stays, and can do nothing until you undo this."
  exit
fi

failed=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:3} ${*: -1}" >&2; failed=1; }; }
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of what $user had."
  case "$KEY $ALSO_OFF" in "ASIA"*" ") stop "$KEY is a session, and the key that it was made with may be stolen too. Put that key's ID in ALSO_OFF, or none if you know that the session came from the password." ;; esac
  had=$(jq -r '.more // ""' "$file")
  if [ "$CHECKED" = no ] && [ -n "$more$had" ]; then
    stop "$user has, or had, more to sign in with:
${more:-$had}
A stolen or new one works again after undo. Change or delete the password, and delete what you don't know. End sessions made with 'aws login': the page says how. Then set CHECKED=yes."
  fi
  t=$(clock 30)
  # What was on before, without what stays off. The last word asks for those that still exist (true) or have been deleted since (false)
  was_on() { jq -r --arg kind "$1" --arg off "$2" --argjson there "$3" --argjson now "$now" '($off | split(" ")) as $off | .[$kind][] | select(.status == "Active") | .id | select(. as $id | ($off | index($id) | not) and (any($now[$kind][]; .id == $id) == $there))' "$file"; }
  for id in $(was_on keys "$KEY $ALSO_OFF" false) $(was_on specific "$ALSO_OFF" false); do echo "$id has been deleted, so there is nothing to put back"; done
  for id in $(was_on keys "$KEY $ALSO_OFF" true); do try aws iam update-access-key --user-name "$user" --status Active --access-key-id "$id"; done
  for id in $(was_on specific "$ALSO_OFF" true); do try aws iam update-service-specific-credential --user-name "$user" --status Active --service-specific-credential-id "$id"; done
  # Sessions that were made with a stolen key outlive it, for up to 36 hours. So those stay refused. Long-lived keys carry no such time, and work
  try aws iam put-user-policy --user-name "$user" --policy-name IR-Contain --policy-document \
    "{\"Version\": \"2012-10-17\", \"Statement\": [{\"Effect\": \"Deny\", \"Action\": \"*\", \"Resource\": \"*\", \"Condition\": {\"DateLessThan\": {\"aws:TokenIssueTime\": \"$t\"}}}]}"
  [ "$failed" = 0 ] || { echo "Not finished, but $user may be open again already. Look at the lines above, and run undo again." >&2; exit 1; }
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  case $KEY in ASIA*) echo "$user is back. $KEY and every other session from before $t stay refused." ;;
    *) echo "$user is back. $KEY stays off, because someone else has a copy. Delete it when the investigation is over. Sessions from before $t stay refused." ;; esac
  echo "The policy IR-Contain on $user does that. The last of those sessions runs out 36 hours after that time. Then you can take it away: aws iam delete-user-policy --user-name $user --policy-name IR-Contain"
  exit
fi

denied() { [ "$(aws iam get-user-policy --user-name "$user" --policy-name IR-Contain --query 'PolicyDocument.Statement[0].[Effect, Condition]' --output text 2> /dev/null | tr '\t' ' ')" = "Deny None" ]; }      # the one that undo leaves has a condition
record="The record for undo is $PWD/$file"
if [ ! -s "$file" ]; then      # a second run doesn't overwrite what was there first
  # Cut from another folder: everything is off by now, so a record made here would bring nothing back
  if denied; then record="$user was cut before, and the record of that isn't in this folder. Undo needs that one, so run it where you made the first cut."; else echo "$now" > "$file"; fi
fi
# The deny comes first. Otherwise the user can make a new key while you switch off the old one
try aws iam put-user-policy --user-name "$user" --policy-name IR-Contain --policy-document '{"Version": "2012-10-17", "Statement": [{"Effect": "Deny", "Action": "*", "Resource": "*"}]}'
now=$(jq -n --argjson keys "$(keys)" --argjson specific "$(specific)" '{keys: $keys, specific: ($specific // [])}')
for id in $(jq -r '.keys[] | select(.status == "Active") | .id' <<< "$now"); do try aws iam update-access-key --user-name "$user" --status Inactive --access-key-id "$id"; done
for id in $(jq -r '.specific[] | select(.status == "Active") | .id' <<< "$now"); do try aws iam update-service-specific-credential --user-name "$user" --status Inactive --service-specific-credential-id "$id"; done

all_off() { left="its keys can't be read"; left=$(jq -rn --argjson keys "$(keys)" --argjson specific "$(specific)" '$keys + ($specific // []) | map(select(.status == "Active") | .id) | join(" ")') && [ -z "$left" ]; }
again all_off || { echo "STILL ON: $left" >&2; failed=1; }
again denied || { echo "THE DENIAL IS GONE. Someone else may have taken it away. Freeze the account from above instead." >&2; failed=1; }
[ "$failed" = 0 ] || { echo "Not finished. Run it again, and look at the lines above." >&2; exit 1; }
echo "$user is cut off. $record"
echo "Run this script again in 15 minutes. AWS can go on accepting an old key for about 11, and anything made in the meantime shows up then."
)
