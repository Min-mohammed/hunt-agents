(
RUN=no                       # no only shows. yes does it. undo opens the role again
WHAT=sessions                # sessions ends what was handed out until now. all also refuses new ones, so whatever uses the role stops
ACCOUNT='{{AWS_ACCOUNT}}'    # the account the role is in
ROLE='{{AWS_ROLE}}'          # the role's name, without the path
OLD=no                       # for undo: yes also lets sessions from before the cut in again, stolen ones included

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER=''
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
case $OLD in no | yes) ;; *) stop "OLD has to be no or yes." ;; esac
case $WHAT in sessions | all) ;; *) stop "WHAT has to be sessions or all." ;; esac
me=$(aws sts get-caller-identity --output json)
[ "$(jq -r .Account <<< "$me")" = "$ACCOUNT" ] || stop "You're signed in to account $(jq -r .Account <<< "$me"), not $ACCOUNT."
role=$(aws iam get-role --role-name "$ROLE" --query Role --output json) || stop "There is no role '$ROLE' in this account."
case $(jq -r .Path <<< "$role") in
  /aws-service-role/*) stop "$ROLE belongs to an AWS service, and only that service can use or change it." ;;
  /aws-reserved/sso.amazonaws.com/*) stop "$ROLE comes from IAM Identity Center. End the person's sessions and take the permission set away there." ;;
esac
case $(jq -r .Arn <<< "$me") in *":assumed-role/$ROLE/"*) stop "$ROLE is the role you're using." ;; esac

echo "Role $(jq -r .Arn <<< "$role")"
echo "  may be taken by: $(jq -c '[.AssumeRolePolicyDocument.Statement] | flatten | map(select(.Effect == "Allow") | .Principal)' <<< "$role")"
profiles=$(aws iam list-instance-profiles-for-role --role-name "$ROLE" --query 'InstanceProfiles[].InstanceProfileName' --output text)
[ -z "$profiles" ] || echo "  handed out by machines with instance profile: $profiles"
# The time comes from Amazon. If the clock of your computer is slow, a rule with its time would let the newest stolen session through
clock() {
  local t; t=$(curl -sI -m 10 "${AWS_ENDPOINT_URL:-https://sts.amazonaws.com}" | tr -d '\r' | sed -n 's/^[Dd]ate: //p') || t=''
  [ -n "$t" ] || echo "Amazon's clock can't be reached, so this goes by the clock of your computer. Check that it's right." >&2
  jq -rn --arg t "$t" --argjson plus "$1" '(if $t == "" then now | floor else $t | strptime("%a, %d %b %Y %H:%M:%S GMT") | mktime end) + $plus | todate'
}
has() { aws iam list-role-policies --role-name "$ROLE" --query PolicyNames --output json | jq -e --arg n "$1" 'index($n)' > /dev/null; }

old_ones() {      # refuses every session from before the time you give it
  aws iam put-role-policy --role-name "$ROLE" --policy-name IR-Contain-Sessions --policy-document \
    "{\"Version\": \"2012-10-17\", \"Statement\": [{\"Effect\": \"Deny\", \"Action\": \"*\", \"Resource\": \"*\", \"Condition\": {\"DateLessThan\": {\"aws:TokenIssueTime\": \"$1\"}}}]}"
}

if [ "$RUN" = no ]; then echo "Practice run. RUN=yes with WHAT=$WHAT would block it."; exit; fi
if [ "$RUN" = undo ]; then
  # Read once. If this call is refused, that must not pass for "the rule isn't there"
  rules=$(aws iam list-role-policies --role-name "$ROLE" --query PolicyNames --output json) || { echo "NOT OPENED. The rules on $ROLE can't be read, so nothing was changed. Run undo again." >&2; exit 1; }
  on() { jq -e --arg n "$1" 'index($n)' <<< "$rules" > /dev/null; }
  on IR-Contain-Sessions || on IR-Contain-All || { echo "Neither rule is on $ROLE. If you cut it a moment ago, wait a minute and run this again."; exit; }
  # After WHAT=all, someone may have taken sessions since the cut. Only IR-Contain-All refuses those, so the rule about old sessions moves up to now before that one goes
  if [ "$OLD" = no ] && on IR-Contain-All; then
    now=$(clock 30)
    moved() { [ "$(aws iam get-role-policy --role-name "$ROLE" --policy-name IR-Contain-Sessions --query 'PolicyDocument.Statement[0].Condition.DateLessThan."aws:TokenIssueTime"' --output text)" = "$now" ]; }
    { old_ones "$now" && again moved; } || { echo "NOT OPENED. The rule about old sessions couldn't be moved to now, so $ROLE stays cut off. Run undo again." >&2; exit 1; }
  fi
  # Stolen credentials work again as soon as the rule about old sessions goes. So it stays until the longest session has run out
  if on IR-Contain-Sessions || { [ "$OLD" = no ] && on IR-Contain-All; }; then
    cut=$(aws iam get-role-policy --role-name "$ROLE" --policy-name IR-Contain-Sessions --query 'PolicyDocument.Statement[0].Condition.DateLessThan."aws:TokenIssueTime"' --output text)
    over=$(jq -rn --arg cut "$cut" --argjson max "$(jq '[.MaxSessionDuration // 3600, .MaxSigninSessionDuration // 43200, 21600] | max' <<< "$role")" '($cut | fromdate) + $max | todate')
    if [ "$OLD" = yes ] || [[ $(clock 0) > $over ]]; then aws iam delete-role-policy --role-name "$ROLE" --policy-name IR-Contain-Sessions; echo "Sessions from before $cut are no longer refused."
    else
      echo "Sessions from after $cut work. Those from before stay refused, because stolen ones haven't run out yet. Run undo again after $over to take that rule away."
      if on IR-Contain-All; then echo "Wait half a minute before you restart anything, or it gets a session that is refused too."; fi
    fi
  fi
  if on IR-Contain-All; then aws iam delete-role-policy --role-name "$ROLE" --policy-name IR-Contain-All; echo "The role is open again."; fi
  exit
fi
now=$(clock 30)      # half a minute ahead, as Amazon's own console does it
if [ "$WHAT" = all ]; then
  aws iam put-role-policy --role-name "$ROLE" --policy-name IR-Contain-All --policy-document '{"Version": "2012-10-17", "Statement": [{"Effect": "Deny", "Action": "*", "Resource": "*"}]}'
fi
old_ones "$now"
there() { has IR-Contain-Sessions && { [ "$WHAT" = sessions ] || has IR-Contain-All; }; }
if ! again there; then echo "NOT CUT. The rule isn't there. Someone else may have taken it away. Freeze the account from above instead." >&2; exit 1; fi
if [ "$WHAT" = all ]; then echo "$ROLE is cut off, for old and new sessions."
else echo "Every session of $ROLE from before $now is cut off. Whoever can still take the role gets a new one, so close that way too."; fi
echo "Some requests can still pass for about 11 minutes. Run this once more after 15. That also ends sessions that your own programs started in between, so restart those after the second run."
)
