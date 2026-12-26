(
RUN=no                       # no only shows. yes does it. undo puts back what was there
ACCOUNT='{{AWS_ACCOUNT}}'
REGIONS=''                   # empty means every region that is on

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER=''
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
me=$(aws sts get-caller-identity --query Account --output text)
[ "$me" = "$ACCOUNT" ] || stop "You're signed in to account $me, not $ACCOUNT."
ONLY=$REGIONS
[ -n "$REGIONS" ] || REGIONS=$(aws ec2 describe-regions --query 'Regions[].RegionName' --output text)
file="before-imdsv2-$ACCOUNT.txt"; failed=0; n=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:3} ${*: -3}" >&2; failed=1; }; }

if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of how it was."
  rm -f "$file.left"
  while read -r region what was; do
    [ -z "$ONLY" ] || [[ " $ONLY " == *" $region "* ]] || { echo "$region $what $was" >> "$file.left"; continue; }
    if [ "$what" = new-machines ]; then try aws ec2 modify-instance-metadata-defaults --http-tokens "$was" --region "$region"; continue; fi
    case $(aws ec2 describe-instances --region "$region" --instance-ids "$what" --query 'Reservations[].Instances[].State.Name' --output text 2>&1 || true) in
      *InvalidInstanceID.NotFound* | terminated | shutting-down) echo "$region $what has been deleted, so there is nothing to put back" ;;
      *) try aws ec2 modify-instance-metadata-options --http-endpoint enabled --http-tokens "$was" --instance-id "$what" --region "$region" ;;
    esac
  done < "$file"
  [ "$failed" = 0 ] || exit 1
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  [ ! -f "$file.left" ] || mv "$file.left" "$file"
  echo "Put back. The old way of asking for credentials works again on those machines."
  exit
fi
changed() { [ "$(aws ec2 describe-instances --region "$region" --instance-ids "$id" --query 'Reservations[0].Instances[0].MetadataOptions.HttpTokens' --output text)" = required ]; }
for region in $REGIONS; do
  if ! default=$(aws ec2 get-instance-metadata-defaults --region "$region" --query AccountLevel.HttpTokens --output text) ||
     ! ids=$(aws ec2 describe-instances --region "$region" --filters Name=metadata-options.http-tokens,Values=optional Name=metadata-options.http-endpoint,Values=enabled Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text); then
    echo "NOT READ: $region" >&2; failed=1; continue
  fi
  [ "$default" != None ] || default=no-preference
  if [ "$default" != required ]; then
    if [ "$RUN" = yes ]; then grep -qs "^$region new-machines " "$file" || echo "$region new-machines $default" >> "$file"; try aws ec2 modify-instance-metadata-defaults --http-tokens required --region "$region"; fi
  fi
  for id in $ids; do
    n=$((n + 1)); echo "$region $id accepts version 1"
    if [ "$RUN" = yes ]; then grep -qs "^$region $id " "$file" || echo "$region $id optional" >> "$file"; try aws ec2 modify-instance-metadata-options --http-endpoint enabled --http-tokens required --instance-id "$id" --region "$region"
      again changed || { echo "STILL OLD: $region $id" >&2; failed=1; }
    fi
  done
done
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would change $n machines, and the default for new ones."
else echo "$n machines changed. New ones ask for version 2 as well, unless whoever starts them says otherwise."; fi
)
