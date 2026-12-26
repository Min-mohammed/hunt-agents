(
RUN=no                       # no only shows. yes closes it. undo puts back what was there
ACCOUNT='{{AWS_ACCOUNT}}'
BUCKETS=''                   # empty closes every bucket in the account. Or name the ones to close, with spaces between
REGIONS=''                   # where to stop public disk copies and images. Empty means every region that is on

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
file="before-public-$ACCOUNT.txt"; failed=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:3} $what" >&2; failed=1; }; }
closed='BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true'

# Prints the four settings of a bucket or of the account, or none
s3() {
  local text
  if text=$("$@" --query "PublicAccessBlockConfiguration.join(',', [join('', ['BlockPublicAcls=', to_string(BlockPublicAcls)]), join('', ['IgnorePublicAcls=', to_string(IgnorePublicAcls)]), join('', ['BlockPublicPolicy=', to_string(BlockPublicPolicy)]), join('', ['RestrictPublicBuckets=', to_string(RestrictPublicBuckets)])])" --output text 2>&1); then echo "$text"
  elif [[ $text == *NoSuchPublicAccessBlockConfiguration* ]]; then echo none
  else echo "$text" >&2; return 1; fi
}
look() {
  case $1 in
    account) s3 aws s3control get-public-access-block --account-id "$ACCOUNT" ;;
    bucket) s3 aws s3api get-public-access-block --bucket "$2" --expected-bucket-owner "$ACCOUNT" ;;
    snapshots) aws ec2 get-snapshot-block-public-access-state --region "$2" --query State --output text ;;
    image:*) if [ "$(aws ec2 describe-images --region "$2" --image-ids "${1#image:}" --query 'Images[0].Public' --output text)" = True ]; then echo public; else echo private; fi ;;
    images) aws ec2 get-image-block-public-access-state --region "$2" --query ImageBlockPublicAccessState --output text ;;
  esac
}
put() {
  what="$1 $2"
  case "$1 $3" in
    "account none") try aws s3control delete-public-access-block --account-id "$ACCOUNT" ;;
    "bucket none") try aws s3api delete-public-access-block --bucket "$2" --expected-bucket-owner "$ACCOUNT" ;;
    account*) try aws s3control put-public-access-block --account-id "$ACCOUNT" --public-access-block-configuration "$3" ;;
    bucket*) try aws s3api put-public-access-block --bucket "$2" --expected-bucket-owner "$ACCOUNT" --public-access-block-configuration "$3" ;;
    "snapshots unblocked") try aws ec2 disable-snapshot-block-public-access --region "$2" ;;
    image:*" public") try aws ec2 modify-image-attribute --region "$2" --image-id "${1#image:}" --launch-permission 'Add=[{Group=all}]' ;;
    image:*) try aws ec2 modify-image-attribute --region "$2" --image-id "${1#image:}" --launch-permission 'Remove=[{Group=all}]' ;;
    "images unblocked") try aws ec2 disable-image-block-public-access --region "$2" ;;
    snapshots*) try aws ec2 enable-snapshot-block-public-access --region "$2" --state "$3" ;;
    images*) try aws ec2 enable-image-block-public-access --region "$2" --image-block-public-access-state "$3" ;;
  esac
}
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of how it was."
  rm -f "$file.left"
  while read -r kind name was; do
    case $kind in account | bucket) only=$BUCKETS ;; *) only=$ONLY ;; esac
    if [ -z "$only" ] || [[ " $only " == *" $name "* ]]; then put "$kind" "$name" "$was"; else echo "$kind $name $was" >> "$file.left"; fi
  done < "$file"
  [ "$failed" = 0 ] || { echo "Not finished. Look at the lines above. If only images failed, AWS can take 10 minutes to lift their block. Run undo again after that. If a bucket or an image has been deleted, take its line out of $file first." >&2; exit 1; }
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  [ ! -f "$file.left" ] || mv "$file.left" "$file"
  echo "Put back as it was. What was public before is public again, also anything that the attacker opened."
  exit
fi

if [ -n "$BUCKETS" ]; then list=$(for b in $BUCKETS; do echo "bucket $b $closed"; done); else
  list="account $ACCOUNT $closed"
  echo "Buckets that a policy makes public now. Whatever they serve stops:"
  if all=$(aws s3api list-buckets --query 'Buckets[].Name' --output text); then
    for b in $all; do
      if text=$(aws s3api get-bucket-policy-status --bucket "$b" --query PolicyStatus.IsPublic --output text 2>&1); then [ "$text" != True ] || echo "  $b"
      elif [[ $text != *NoSuchBucketPolicy* ]]; then echo "  $b can't be read, so look at it yourself"; fi
    done
  else echo "  The buckets can't be listed with your account"; fi
  echo "Buckets and objects that an ACL makes public aren't in this list. They stop as well."
fi
for r in $REGIONS; do list="$list
snapshots $r block-all-sharing
images $r block-new-sharing"
  # That only stops new ones. Images that are public already have to be closed one by one
  if open=$(aws ec2 describe-images --region "$r" --owners self --filters Name=is-public,Values=true --query 'Images[].ImageId' --output text); then for i in $open; do list="$list
image:$i $r private"; done; else echo "NOT READ: images in $r" >&2; failed=1; fi
done
settled() { [ "$(look "$kind" "$name")" = "$want" ]; }
while read -r kind name want; do
  if ! was=$(look "$kind" "$name"); then echo "NOT READ: $kind $name" >&2; failed=1; continue; fi
  [ "$was" != "$want" ] || continue
  echo "$kind $name: $was"
  [ "$RUN" = yes ] || continue
  grep -qs "^$kind $name " "$file" || echo "$kind $name $was" >> "$file"
  put "$kind" "$name" "$want"
  if [ "$kind" = images ]; then echo "  AWS takes up to 10 minutes for this one. Run this again to check it"; continue; fi
  again settled || { echo "STILL OPEN: $kind $name" >&2; failed=1; }
done <<< "$list"
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would close what is listed here."; else echo "Closed to the public. Access that was given to one other account by name is still there, except on a bucket whose policy is public too."; fi
)
