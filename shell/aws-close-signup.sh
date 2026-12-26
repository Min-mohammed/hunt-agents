(
RUN=no                       # no only shows. yes does it. undo opens what this closed
ACCOUNT='{{AWS_ACCOUNT}}'
REGION='{{AWS_REGION}}'
USER_POOL='{{AWS_USER_POOL}}' # like us-east-1_AbCdEfGhI. Nobody can register themselves any more
IDENTITY_POOL=''             # like us-east-1:1234-... Nobody gets AWS credentials without signing in any more. Empty leaves it out

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER='' AWS_REGION=$REGION AWS_DEFAULT_REGION=$REGION
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
me=$(aws sts get-caller-identity --query Account --output text)
[ "$me" = "$ACCOUNT" ] || stop "You're signed in to account $me, not $ACCOUNT."
users() { aws cognito-idp describe-user-pool --user-pool-id "$USER_POOL" --query UserPool --output json; }
guests() { if [ -n "$IDENTITY_POOL" ]; then aws cognito-identity describe-identity-pool --identity-pool-id "$IDENTITY_POOL" --output json; else echo null; fi; }
mfa() { aws cognito-idp get-user-pool-mfa-config --user-pool-id "$USER_POOL" --output json | jq -S .; }
pool=$(users) || stop "There is no user pool $USER_POOL in $REGION."
factors=$(mfa) || stop "The second factors of $USER_POOL can't be read."
ident=$(guests) || stop "There is no identity pool $IDENTITY_POOL in $REGION."
file="before-signup-$USER_POOL.json"; file2="before-signup-${IDENTITY_POOL//:/_}.json"      # one record for each pool
echo "$(jq -r .Name <<< "$pool"): $(jq -r 'if .AdminCreateUserConfig.AllowAdminCreateUserOnly then "only administrators add people" else "anyone can register themselves" end' <<< "$pool")"
[ "$ident" = null ] || jq -r '"\(.IdentityPoolName): \(if .AllowUnauthenticatedIdentities then "gives AWS credentials to anyone" else "asks people to sign in" end)"' <<< "$ident"
left="NOT CLOSED: no IDENTITY_POOL is filled in, so guests may still get AWS credentials."
if [ "$RUN" = no ]; then
  if [ "$ident" = null ]; then echo "Practice run. RUN=yes would close the sign-up only."; echo "$left"; else echo "Practice run. RUN=yes would close both."; fi
  exit
fi

if [ "$RUN" = undo ]; then
  [ -s "$file" ] || [ -s "$file2" ] || stop "There is no $file here, so there's no record of how it was."
  [ "$ident" = null ] || [ -s "$file2" ] || stop "There is no $file2 here, so there's no record of how $IDENTITY_POOL was."
  # With a second identity pool, the user pool was put back already. Then it stays as it is now
  if [ -s "$file" ]; then only=$(jq '.AdminCreateUserConfig.AllowAdminCreateUserOnly // false' "$file"); else only=$(jq '.AdminCreateUserConfig.AllowAdminCreateUserOnly // false' <<< "$pool"); fi
  anyone=false
  [ "$ident" = null ] || anyone=$(jq '.AllowUnauthenticatedIdentities // false' "$file2")
else
  [ -s "$file" ] || jq --argjson f "$factors" '. + {SecondFactors: $f}' <<< "$pool" > "$file"
  [ "$ident" = null ] || [ -s "$file2" ] || echo "$ident" > "$file2"
  only=true; anyone=false
fi
failed=0
# These calls set everything you leave out back to its default. So send all of it, as it is now, with one thing changed.
# The list of what can be sent comes from the AWS CLI itself
can=$(aws cognito-idp update-user-pool --generate-cli-skeleton | jq -c keys)
aws cognito-idp update-user-pool --cli-input-json "$(jq --argjson can "$can" --argjson only "$only" '
  .PoolName = .Name | .UserPoolId = .Id | with_entries(select(.key as $k | $can | index($k))) | .AdminCreateUserConfig.AllowAdminCreateUserOnly = $only
  | if .Policies.PasswordPolicy.TemporaryPasswordValidityDays then del(.AdminCreateUserConfig.UnusedAccountValidityDays) else . end' <<< "$pool")" > /dev/null || { echo "FAILED: $USER_POOL" >&2; failed=1; }
# Authenticator apps and passkeys are kept apart from the rest, and Amazon doesn't say what this call does to them. If they changed, put them back
if [ "$(mfa)" != "$factors" ]; then
  aws cognito-idp set-user-pool-mfa-config --cli-input-json "$(jq --arg p "$USER_POOL" '(if .MfaConfiguration == "OFF" then {MfaConfiguration, WebAuthnConfiguration} else . end) | with_entries(select(.value != null)) + {UserPoolId: $p}' <<< "$factors")" > /dev/null || true
  [ "$(mfa)" = "$factors" ] || { echo "CHECK THIS: the second factors of $USER_POOL changed. How they were is in $file" >&2; failed=1; }
fi
if [ "$ident" != null ]; then
  can=$(aws cognito-identity update-identity-pool --generate-cli-skeleton | jq -c keys)
  aws cognito-identity update-identity-pool --cli-input-json "$(jq --argjson can "$can" --argjson anyone "$anyone" 'with_entries(select(.key as $k | $can | index($k))) | .AllowUnauthenticatedIdentities = $anyone' <<< "$ident")" > /dev/null || { echo "FAILED: $IDENTITY_POOL" >&2; failed=1; }
fi
# Compare with how it was. Only the one setting may differ
other=$(jq -nr --argjson a "$pool" --argjson b "$(users)" --argjson c "$ident" --argjson d "$(guests)" --argjson only "$only" --argjson anyone "$anyone" '
  def same($x; $y): [($x // {}), ($y // {})] | map(del(.LastModifiedDate, .AdminCreateUserConfig, .AllowUnauthenticatedIdentities, .EstimatedNumberOfUsers)) | .[0] as $p | .[1] as $q | ($p + $q | keys[]) | select($p[.] != $q[.]);
  [same($a; $b), same($c; $d), (if ($b.AdminCreateUserConfig.AllowAdminCreateUserOnly // false) != $only then "sign-up is NOT as asked" else empty end),
   (if $d != null and ($d.AllowUnauthenticatedIdentities // false) != $anyone then "guests are NOT as asked" else empty end)] | join(", ")')
[ -z "$other" ] || { echo "CHECK THIS, it isn't as it should be: $other. How it was is in $file" >&2; failed=1; }
[ "$failed" = 0 ] || exit 1
if [ "$RUN" = undo ]; then
  for f in "$file" "$file2"; do [ ! -s "$f" ] || { [ "$f" = "$file2" ] && [ "$ident" = null ]; } || mv "$f" "$f.undone-$(date -u +%Y%m%d-%H%M%S)"; done
  if [ "$ident" = null ]; then echo "The sign-up is as it was. No IDENTITY_POOL is filled in, so guests stay as they are now."; else echo "Open again, as it was."; fi
else
  if [ "$ident" = null ]; then echo "The sign-up is closed."; echo "$left"; else echo "Both are closed."; fi
  echo "Accounts that exist can still sign in and get new credentials. Those that were handed out work until the role is cut."
fi
)
