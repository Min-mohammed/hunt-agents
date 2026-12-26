(
RUN=no                       # no only shows. yes isolates it. undo puts it back
AFTER=leave                  # leave: it keeps running, and memory survives. stop: switch it off at the end, which also ends connections that are open
ACCOUNT='{{AWS_ACCOUNT}}'
REGION='{{AWS_REGION}}'
INSTANCE='{{AWS_INSTANCE}}'  # i-...

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export AWS_PAGER='' AWS_REGION=$REGION AWS_DEFAULT_REGION=$REGION
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
case $AFTER in leave | stop) ;; *) stop "AFTER has to be leave or stop." ;; esac
me=$(aws sts get-caller-identity --query Account --output text)
[ "$me" = "$ACCOUNT" ] || stop "You're signed in to account $me, not $ACCOUNT."
vm=$(aws ec2 describe-instances --instance-ids "$INSTANCE" --query 'Reservations[0].Instances[0]' --output json) || stop "There is no $INSTANCE in $REGION."
[ "$vm" != null ] || stop "There is no $INSTANCE in $REGION."
state=$(jq -r .State.Name <<< "$vm")
case $state in terminated | shutting-down) stop "$INSTANCE is already being deleted." ;; esac
vpc=$(jq -r .VpcId <<< "$vm")
group=$(jq -r '[.Tags[]? | select(.Key == "aws:autoscaling:groupName") | .Value][0] // ""' <<< "$vm")
profile=$(aws ec2 describe-iam-instance-profile-associations --filters "Name=instance-id,Values=$INSTANCE" --query "IamInstanceProfileAssociations[?State=='associated'] | [0].{id: AssociationId, arn: IamInstanceProfile.Arn}" --output json)
file="before-$INSTANCE.json"; paused="paused-${group//\//%2F}.txt"      # a group's name can have a / in it
spot=$(jq -r '.InstanceLifecycle == "spot"' <<< "$vm")

echo "$INSTANCE, $(jq -r '[.Tags[]? | select(.Key == "Name") | .Value][0] // "no name"' <<< "$vm"), $state, started $(jq -r .LaunchTime <<< "$vm")"
jq -r '"  addresses: \(.PrivateIpAddress // "-") \(.PublicIpAddress // "")", "  key pair: \(.KeyName // "none")", (.NetworkInterfaces[] | "  \(.NetworkInterfaceId) in security groups \([.Groups[].GroupId] | join(" "))")' <<< "$vm"
[ "$profile" = null ] || echo "  role: $(jq -r .arn <<< "$profile"). What it already handed out keeps working, so cut the role as well"
[ "$spot" = false ] || echo "  a Spot machine. AWS can't protect those from deletion"
[ -z "$group" ] || echo "  part of Auto Scaling group $group, which would delete it as unhealthy. That gets paused"
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would close its network, take its role off, protect it from deletion and copy its disks."; exit; fi

failed=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:3}" >&2; failed=1; }; }
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of how it was."
  while read -r eni groups; do
    # shellcheck disable=SC2086
    try aws ec2 modify-network-interface-attribute --network-interface-id "$eni" --groups $groups
  done < <(jq -r '.nics[] | "\(.id) \(.groups | join(" "))"' "$file")
  arn=$(jq -r '.profile.arn // empty' "$file")
  if [ -n "$arn" ] && [ "$profile" = null ]; then try aws ec2 associate-iam-instance-profile --instance-id "$INSTANCE" --iam-instance-profile "Arn=$arn"; fi
  [ "$(jq -r .protected "$file")" = true ] || [ "$spot" = true ] || try aws ec2 modify-instance-attribute --instance-id "$INSTANCE" --no-disable-api-termination
  if [ "$(jq -r .state "$file")" = running ] && [ "$state" != running ]; then try aws ec2 start-instances --instance-ids "$INSTANCE"; fi
  [ "$spot" = true ] || [ "$(jq -r '.shutdown // empty' "$file")" != terminate ] || try aws ec2 modify-instance-attribute --instance-id "$INSTANCE" --instance-initiated-shutdown-behavior terminate
  # shellcheck disable=SC2046
  if [ -n "$group" ] && [ -s "$paused" ]; then
    others=$(aws ec2 describe-instances --filters "$(jq -nc --arg g "$group" '[{Name: "tag:aws:autoscaling:groupName", Values: [$g]}]')" --output json | jq -r '[.Reservations[].Instances[] | select(any(.NetworkInterfaces[]?.Groups[]; .GroupName == "IR-Contain")) | .InstanceId] | join(" ")')
    health=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$group" --query 'AutoScalingGroups[0].HealthCheckType' --output text) || health="unknown"
    if [ -n "$others" ]; then echo "The Auto Scaling group stays paused, because it would delete $others, which is still isolated."
    else
      # A group deletes a machine that isn't running or healthy. So it stays paused until this one is
      if [ "$(jq -r .state "$file")" = running ]; then
        echo "Waiting until $INSTANCE is running and healthy. That can take 10 minutes or more."
        { aws ec2 wait instance-running --instance-ids "$INSTANCE" && aws ec2 wait instance-status-ok --instance-ids "$INSTANCE"; } || { echo "NOT FINISHED. $INSTANCE isn't healthy yet. The Auto Scaling group stays paused, or it would delete the machine. Run undo again later." >&2; exit 1; }
      fi
      if [ "$health" != EC2 ]; then
        echo "The Auto Scaling group stays paused, because it doesn't only look at the machine itself. Its health check is: $health. Make sure that this one says $INSTANCE is healthy. Then start the group again, in this folder:"
        echo "  aws autoscaling resume-processes --region $REGION --auto-scaling-group-name $(printf %q "$group") --scaling-processes $(xargs < "$paused") && rm $(printf %q "$paused")"
      elif aws autoscaling resume-processes --auto-scaling-group-name "$group" --scaling-processes $(cat "$paused"); then rm "$paused"
      else echo "FAILED: the Auto Scaling group is still paused" >&2; failed=1; fi
    fi
  fi
  [ "$failed" = 0 ] || exit 1
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  echo "$INSTANCE is back as it was. The copies of its disks are still there."
  exit
fi

if [ ! -s "$file" ]; then
  protected=$(aws ec2 describe-instance-attribute --instance-id "$INSTANCE" --attribute disableApiTermination --query DisableApiTermination.Value --output json)
  shutdown=$(aws ec2 describe-instance-attribute --instance-id "$INSTANCE" --attribute instanceInitiatedShutdownBehavior --query InstanceInitiatedShutdownBehavior.Value --output text)
  jq --argjson profile "$profile" --argjson protected "$protected" --arg shutdown "$shutdown" '{state: .State.Name, nics: [.NetworkInterfaces[] | {id: .NetworkInterfaceId, groups: [.Groups[].GroupId]}], profile: $profile, protected: $protected, shutdown: $shutdown}' <<< "$vm" > "$file"
fi
if [ -n "$group" ]; then
  more=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$group" --output json | jq -r '["Terminate", "HealthCheck", "ReplaceUnhealthy", "AZRebalance"] - [.AutoScalingGroups[0].SuspendedProcesses[]?.ProcessName] | join(" ")')
  # shellcheck disable=SC2086
  if [ -n "$more" ]; then echo "$more" >> "$paused"; try aws autoscaling suspend-processes --auto-scaling-group-name "$group" --scaling-processes $more; fi
fi

# A security group with no rules lets nothing in or out, except DNS and a few other services of Amazon's that these groups don't filter. A new one starts with a rule that lets everything out, so that goes first
sg=$(aws ec2 describe-security-groups --filters "Name=vpc-id,Values=$vpc" Name=group-name,Values=IR-Contain --output json | jq -r '.SecurityGroups[0].GroupId // ""')
if [ -z "$sg" ]; then
  sg=$(aws ec2 create-security-group --group-name IR-Contain --description 'Incident containment, no traffic' --vpc-id "$vpc" --query GroupId --output text)
  aws ec2 wait security-group-exists --group-ids "$sg"
fi
rules() { aws ec2 describe-security-group-rules --filters "Name=group-id,Values=$sg" --query "SecurityGroupRules[?IsEgress==\`$1\`].SecurityGroupRuleId" --output text; }
no_rules() {
  local out in; out=$(rules true) && in=$(rules false) || return 1
  [ -n "$out$in" ] || return 0
  # shellcheck disable=SC2086
  [ -z "$out" ] || aws ec2 revoke-security-group-egress --group-id "$sg" --security-group-rule-ids $out > /dev/null || true
  # shellcheck disable=SC2086
  [ -z "$in" ] || aws ec2 revoke-security-group-ingress --group-id "$sg" --security-group-rule-ids $in > /dev/null || true
  return 1      # and look again
}
again no_rules || { echo "FAILED: $sg still has rules" >&2; failed=1; }
for eni in $(jq -r '.NetworkInterfaces[].NetworkInterfaceId' <<< "$vm"); do try aws ec2 modify-network-interface-attribute --network-interface-id "$eni" --groups "$sg"; done

[ "$profile" = null ] || try aws ec2 disassociate-iam-instance-profile --association-id "$(jq -r .id <<< "$profile")"
[ "$spot" = true ] || try aws ec2 modify-instance-attribute --instance-id "$INSTANCE" --disable-api-termination
# That doesn't stop a shutdown from inside, which deletes a machine that is set to terminate
[ "$spot" = true ] || [ "$(jq -r '.shutdown // empty' "$file")" != terminate ] || try aws ec2 modify-instance-attribute --instance-id "$INSTANCE" --instance-initiated-shutdown-behavior stop
if copies=$(aws ec2 create-snapshots --instance-specification "InstanceId=$INSTANCE" --description "Evidence from $INSTANCE" --copy-tags-from-source volume --query 'Snapshots[].SnapshotId' --output text); then echo "Copies of its disks: $copies"
else echo "FAILED: the disks were not copied" >&2; failed=1; fi
[ "$AFTER" = leave ] || [ "$state" != running ] || try aws ec2 stop-instances --instance-ids "$INSTANCE"

closed() { open="$INSTANCE can't be read"; open=$(aws ec2 describe-instances --instance-ids "$INSTANCE" --output json | jq -r --arg sg "$sg" '[.Reservations[0].Instances[0].NetworkInterfaces[] | select([.Groups[].GroupId] != [$sg]) | .NetworkInterfaceId] | join(" ")') && [ -z "$open" ]; }
again closed || { echo "STILL OPEN: $open" >&2; failed=1; }
again no_rules || { echo "STILL OPEN: $sg has rules in it, or can't be read" >&2; failed=1; }
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
echo "$INSTANCE is isolated. The record for undo is $PWD/$file"
[ "$AFTER" = stop ] || echo "Connections that were open can stay open, and DNS still works. If someone is on it now, run this again with AFTER=stop. That ends both, and what is in its memory is lost."
)
