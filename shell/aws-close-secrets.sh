(
RUN=no                       # no only shows. yes closes them. undo puts the old policies back
ACCOUNT='{{AWS_ACCOUNT}}'
REGION='{{AWS_REGION}}'
SECRETS=''                   # empty means every secret in the region. Or name them, with spaces between
ALSO=''                      # ARNs of roles that must go on reading them, with spaces between. You are always on the list

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER='' AWS_REGION=$REGION AWS_DEFAULT_REGION=$REGION
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
me=$(aws sts get-caller-identity --output json)
[ "$(jq -r .Account <<< "$me")" = "$ACCOUNT" ] || stop "You're signed in to account $(jq -r .Account <<< "$me"), not $ACCOUNT."
mine=$(jq -r .Arn <<< "$me")
case $mine in
  *:assumed-role/*) name=${mine#*:assumed-role/}; mine=$(aws iam get-role --role-name "${name%%/*}" --query Role.Arn --output text) ;;
  *:user/*) ;;
  *) stop "Sign in with a role or a user. $mine can't be kept on the list." ;;
esac
for a in $ALSO; do [[ $a =~ ^arn:aws[a-z-]*:iam::[0-9]{12}:(role|user)/[A-Za-z0-9_+=,.@/-]+$ ]] || stop "'$a' isn't the ARN of one role."; done
keep=$(jq -nc --arg a "$mine $ALSO" '$a | split(" ") | map(select(. != "")) | unique')
[ -n "$SECRETS" ] || SECRETS=$(aws secretsmanager list-secrets --query 'SecretList[].ARN' --output text)
[ -n "$SECRETS" ] || stop "There are no secrets in $REGION."

dir="before-secrets-$ACCOUNT-$REGION"; failed=0; n=0
[ "$RUN" != undo ] || [ -d "$dir" ] || stop "There is no folder $dir here, so there's no record of the old policies."
block=$(jq -nc --argjson keep "$keep" '{Sid: "IRContain", Effect: "Deny", Principal: "*", Resource: "*", Condition: {ArnNotLike: {"aws:PrincipalArn": $keep}},
  Action: ["secretsmanager:GetSecretValue", "secretsmanager:PutSecretValue", "secretsmanager:UpdateSecret", "secretsmanager:UpdateSecretVersionStage", "secretsmanager:RotateSecret", "secretsmanager:DeleteSecret", "secretsmanager:PutResourcePolicy", "secretsmanager:DeleteResourcePolicy"]}')
[ "$RUN" = undo ] || echo "Still allowed afterwards: $(jq -r 'join(" ")' <<< "$keep"). Nobody else can undo this."
blocked() { [[ $(aws secretsmanager get-resource-policy --secret-id "$arn" --query ResourcePolicy --output text) == *IRContain* ]]; }
for s in $SECRETS; do
  if ! now=$(aws secretsmanager get-resource-policy --secret-id "$s" --output json); then echo "NOT READ: $s" >&2; failed=1; continue; fi
  arn=$(jq -r .ARN <<< "$now"); name=${arn##*:}; saved="$dir/${name//\//__}.json"
  if [ "$RUN" = no ]; then echo "  $(jq -r .Name <<< "$now")"; n=$((n + 1)); continue; fi
  if [ "$RUN" = undo ]; then
    [ -s "$saved" ] || continue
    if old=$(jq -er '.ResourcePolicy // empty' "$saved"); then aws secretsmanager put-resource-policy --secret-id "$arn" --resource-policy "$old" > /dev/null || { echo "FAILED: $s" >&2; failed=1; continue; }
    else aws secretsmanager delete-resource-policy --secret-id "$arn" > /dev/null || { echo "FAILED: $s" >&2; failed=1; continue; }; fi
    rm "$saved"; n=$((n + 1)); continue
  fi
  mkdir -p "$dir"
  if [ ! -s "$saved" ]; then
    # Closed before, but the record is gone or in another folder. What is there now isn't the old policy
    if [[ $(jq -r '.ResourcePolicy // ""' <<< "$now") == *IRContain* ]]; then echo "  closed before, and its old policy isn't in $dir, so undo from here leaves it closed: $s"; else echo "$now" > "$saved"; fi
  fi
  # What the policy says already stays in it. The block is added
  new=$(jq -c --argjson block "$block" '(.ResourcePolicy // "{\"Version\": \"2012-10-17\", \"Statement\": []}") | fromjson | .Statement = ([.Statement] | flatten | map(select(.Sid != "IRContain"))) + [$block]' <<< "$now")
  if aws secretsmanager put-resource-policy --secret-id "$arn" --resource-policy "$new" > /dev/null && again blocked; then n=$((n + 1)); else echo "STILL OPEN: $s" >&2; failed=1; fi
done
[ "$failed" = 0 ] || { echo "Not finished. $n secrets done. Look at the lines above, and run it again." >&2; exit 1; }
case $RUN in
  no) echo "Practice run. RUN=yes would close these $n secrets in $REGION, and programs that read them get an error." ;;
  yes) echo "$n secrets in $REGION are closed. Other regions are not. Whoever read one before still has the value, so change it where it's used. The old policies are in $PWD/$dir" ;;
  undo) echo "$n secrets have their old policy back, with everyone it let in before. Look in them for accounts that you don't know." ;;
esac
)
