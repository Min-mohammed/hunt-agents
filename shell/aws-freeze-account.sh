(
# Run this in the organization's management account, or as its delegated administrator for policies
RUN=no                              # no only shows. yes freezes the account. undo opens it again
WHAT=all                            # all: every action by everybody. models: only Bedrock, SageMaker endpoints and Claude Platform on AWS
ACCOUNT='{{AWS_ACCOUNT}}'           # the account to freeze
KEEP='{{AWS_RESPONDER_ROLE}}'       # the ARN of a role in that account which keeps working. It's yours

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER=''
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
case $WHAT in
  all) actions='["*"]' ;;
  models) actions='["bedrock:*", "bedrock-mantle:*", "bedrock-agentcore:*", "aws-external-anthropic:*", "sagemaker:Invoke*"]' ;;
  *) stop "WHAT has to be all or models." ;;
esac
[[ $KEEP =~ ^arn:aws[a-z-]*:iam::$ACCOUNT:role/[A-Za-z0-9_+=,.@/-]+$ ]] || stop "KEEP has to be the ARN of one role in account $ACCOUNT, without a wildcard."
org=$(aws organizations describe-organization --query Organization --output json) || stop "This account isn't in an organization, so there is no policy above it."
[ "$(jq -r .MasterAccountId <<< "$org")" != "$ACCOUNT" ] || stop "$ACCOUNT is the management account. These policies don't work there."
name=$(aws organizations describe-account --account-id "$ACCOUNT" --query Account.Name --output text) || stop "Account $ACCOUNT isn't in this organization."
aws organizations list-roots --query 'Roots[0].PolicyTypes' --output json | jq -e 'any(.[]?; .Type == "SERVICE_CONTROL_POLICY" and .Status == "ENABLED")' > /dev/null || stop "Service control policies are off in this organization. Turning them on is a decision of its own."

title="IR-Contain-$WHAT-$ACCOUNT"
policy=$(jq -nc --argjson actions "$actions" --arg keep "$KEEP" '{Version: "2012-10-17", Statement: [{Sid: "IRContain", Effect: "Deny", Action: $actions, Resource: "*", Condition: {ArnNotLike: {"aws:PrincipalArn": $keep}}}]}')
id=$(aws organizations list-policies --filter SERVICE_CONTROL_POLICY --output json | jq -r --arg n "$title" '.Policies[] | select(.Name == $n) | .Id')
attached() { aws organizations list-policies-for-target --target-id "$ACCOUNT" --filter SERVICE_CONTROL_POLICY --output json; }
on() { attached | jq -e --arg i "$id" 'any(.Policies[]; .Id == $i)' > /dev/null; }
echo "Account $ACCOUNT, $name. Policies attached to it now:"
attached | jq -r '.Policies[] | "  \(.Name)"'

if [ "$RUN" = no ]; then
  echo "Practice run. RUN=yes would attach $title:"; jq . <<< "$policy"
  if [ "$WHAT" = all ]; then echo "Everything that runs in the account and calls AWS stops too, because its roles are refused like everyone else's."; fi
  exit
fi
if [ "$RUN" = undo ]; then
  [ -n "$id" ] || stop "There is no policy $title."
  if on; then aws organizations detach-policy --policy-id "$id" --target-id "$ACCOUNT"; fi
  again aws organizations delete-policy --policy-id "$id" || { echo "Account $ACCOUNT is open again, but the empty policy $title is still there. Run undo once more." >&2; exit 1; }
  echo "$title is gone. Account $ACCOUNT is open again."
  exit
fi
if [ -z "$id" ]; then
  id=$(aws organizations create-policy --name "$title" --type SERVICE_CONTROL_POLICY --description 'Incident containment' --content "$policy" --query Policy.PolicySummary.Id --output text)
else
  aws organizations update-policy --policy-id "$id" --content "$policy" > /dev/null
fi
if ! on; then aws organizations attach-policy --policy-id "$id" --target-id "$ACCOUNT" || { echo "NOT FROZEN. The policy $title exists, but AWS didn't attach it. An account can have 10 of them. Take one away, or freeze its organizational unit by hand." >&2; exit 1; }; fi
again on || { echo "NOT FROZEN. The policy exists but isn't attached." >&2; exit 1; }
echo "$title is attached. Only $KEEP still gets through. Some requests can still pass for about 11 minutes. Run this once more after 15, to see that it's still attached."
)
