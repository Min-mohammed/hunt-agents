(
RUN=no                       # no only shows. yes isolates it. undo puts it back
AFTER=leave                  # leave: it keeps running. suspend: freeze it with its memory, for up to 60 days. stop: switch it off, memory is lost
PROJECT='{{GCP_PROJECT}}'
ZONE='{{GCP_ZONE}}'          # like us-central1-a
VM='{{GCP_VM}}'
LEFT_GROUP=no                # yes when you know that it's in no instance group, and the script can't find out

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
case $AFTER in leave | suspend | stop) ;; *) stop "AFTER has to be leave, suspend or stop." ;; esac
case $LEFT_GROUP in no | yes) ;; *) stop "LEFT_GROUP has to be no or yes." ;; esac
look() { gcloud compute instances describe "$VM" --zone "$ZONE" --format json; }
vm=$(look) || stop "There is no $VM in $ZONE."
state=$(jq -r .status <<< "$vm")
file="before-$PROJECT-$VM-$ZONE.json"      # with the project, because two projects can have machines of the same name
is_off() { [[ $1 =~ ^(SUSPENDED|TERMINATED|STOPPED)$ ]]; }
maker=$(jq -r '[.metadata.items[]? | select(.key == "created-by") | .value][0] // ""' <<< "$vm")
# Someone on the inside may have changed this text, and it ends up in a command that you paste. So only the address of a group gets through
if [ -n "$maker" ] && ! [[ $maker =~ ^(https://www\.googleapis\.com/compute/v1/)?projects/[a-z0-9.:-]+/(zones|regions)/[a-z0-9-]+/instanceGroupManagers/[a-z]([-a-z0-9]*[a-z0-9])?$ ]]; then maker=odd; fi
case $maker in */regions/*) where="--region $(sed 's,.*/regions/,,; s,/.*,,' <<< "$maker")" ;; *) where="--zone $ZONE" ;; esac
maker=${maker##*/}
# The label stays on a machine that has left its group, so ask the group
# shellcheck disable=SC2086
if [ -z "$maker" ]; then grouped=no
elif [ "$maker" = odd ]; then grouped=odd
elif members=$(gcloud compute instance-groups managed list-instances "$maker" $where --format json 2> /dev/null); then grouped=$(jq -r --arg v "$VM" 'if any(.[]; .instance | endswith("/" + $v)) then "yes" else "no" end' <<< "$members")
else grouped=unknown; fi
leave="gcloud compute instance-groups managed abandon-instances $maker --instances $VM $where"
echo "$VM, $state, made $(jq -r .creationTimestamp <<< "$vm")"
jq -r '(.networkInterfaces[] | "  \(.networkIP) \(.accessConfigs[0].natIP // "") on \(.network | split("/") | last)"), "  tags: \(.tags.items // [] | join(" "))", (.serviceAccounts[]? | "  runs as \(.email). Cut that account as well, because its token works from anywhere")' <<< "$vm"
case $grouped in
  yes) echo "  belongs to instance group $maker, which can delete it, and Google can't protect it there. First run: $leave" ;;
  unknown) echo "  was made by instance group $maker, which can't be read. If it still belongs to it, first run: $leave" ;;
  odd) echo "  its created-by entry isn't the address of an instance group. Look in the console whether it belongs to one" ;;
esac
ssd=(); if jq -e 'any(.disks[]; .type == "SCRATCH")' <<< "$vm" > /dev/null; then ssd=(--discard-local-ssd=false); echo "  has a Local SSD disk, which this can't copy. With suspend or stop, it asks Google to keep that data, and Google can't do that for every machine"; fi
# The machine's own setting for the serial console wins. Without one, the project's setting counts
serial=$(jq -r '[.metadata.items[]? | select(.key == "serial-port-enable") | .value][0] // ""' <<< "$vm")
[ -n "$serial" ] || serial=$(gcloud compute project-info describe --format json 2> /dev/null | jq -r '[.commonInstanceMetadata.items[]? | select(.key == "serial-port-enable") | .value][0] // ""') || serial=unknown
case $serial in
  [Tt][Rr][Uu][Ee] | 1 | [Yy] | [Yy][Ee][Ss]) echo "  its serial console is on. Whoever has an SSH key for it may still get in that way, and it takes no notice of addresses" ;;
  unknown) echo "  the project's settings can't be read, so its serial console may be on. Then whoever has an SSH key for it may still get in that way" ;;
esac
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would close its network, protect it from deletion and copy its disks."; exit; fi

failed=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:4}" >&2; failed=1; }; }
if [ "$RUN" = yes ] && [ "$grouped" = yes ]; then stop "Take $VM out of its group first. Otherwise the group sees that it doesn't answer, and deletes it with the evidence. Run: $leave"; fi
if [ "$RUN" = yes ] && [ "$LEFT_GROUP" = no ] && [[ $grouped = unknown || $grouped = odd ]]; then stop "It isn't clear whether $VM still belongs to an instance group, which could delete it with the evidence. See above. When it's in none, set LEFT_GROUP=yes."; fi
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of how it was."
  case $state in SUSPENDING | STOPPING | PENDING_STOP) stop "$VM is $state. Wait until that is done, and run this again." ;; esac
  was=$(jq -r .state "$file")
  if [ "$was" = RUNNING ]; then case $state in SUSPENDED) try gcloud compute instances resume "$VM" --zone "$ZONE" ;; TERMINATED | STOPPED) try gcloud compute instances start "$VM" --zone "$ZONE" ;; esac; fi
  [ "$(jq -r .protected "$file")" = true ] || try gcloud compute instances update "$VM" --zone "$ZONE" --no-deletion-protection
  [ "$(jq -r .tagged "$file")" = true ] || try gcloud compute instances remove-tags "$VM" --zone "$ZONE" --tags ir-contain
  [ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
  up() { vm=$(look) && state=$(jq -r .status <<< "$vm") && { [ "$was" != RUNNING ] || [ "$state" = RUNNING ]; }; }
  again up || { echo "Not finished. $VM ran before, and is $state now. Run it again." >&2; exit 1; }
  old=$(jq -r --argjson vm "$vm" '(.addresses // []) - [$vm.networkInterfaces[].accessConfigs[]?.natIP // empty] | join(" ")' "$file")
  net="has its network back"; [ "$(jq -r .tagged "$file")" = false ] || net="had the tag ir-contain before this record was made, so it keeps the tag, and its network stays closed"
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  echo "$VM $net. It is $state, and was $was before. Whatever an attacker left on it, in memory or on its disks, is still there."
  echo "The copies of its disks are still there, and so are the firewall rules whose names start with ir-contain. They only touch machines with that tag."
  [ -z "$old" ] || echo "Its public address was $old, and it no longer has that one. Change names and lists that point to it."
  exit
fi
[ -s "$file" ] || jq '{state: .status, protected: (.deletionProtection // false), tagged: any(.tags.items[]?; . == "ir-contain"), addresses: [.networkInterfaces[].accessConfigs[]?.natIP // empty]}' <<< "$vm" > "$file"

# Priority 0 is the strongest there is, and a refusal wins when two are equal. The rules only touch machines with the tag
rule() {
  local project=$1 network=$2 direction=$3 range=$4 side=source now
  local name; name="ir-contain-$(tr '[:upper:]' '[:lower:]' <<< "$direction")-$([ "$range" = ::/0 ] && echo v6 || echo v4)-$(cksum <<< "$network" | cut -d' ' -f1)"
  [ "$direction" = INGRESS ] || side=destination
  if ! now=$(gcloud compute firewall-rules describe "$name" --project "$project" --format json 2> /dev/null); then
    gcloud compute firewall-rules create "$name" --project "$project" --network "$network" --direction "$direction" --action DENY --rules all --priority 0 "--$side-ranges=$range" --target-tags ir-contain --format json > /dev/null || { echo "FAILED: no rule on $network" >&2; failed=1; return; }
    now=$(gcloud compute firewall-rules describe "$name" --project "$project" --format json) || now='{}'
  fi
  jq -e --arg r "$range" '.priority == 0 and (.disabled | not) and .denied[0].IPProtocol == "all" and .targetTags == ["ir-contain"] and ((.sourceRanges // .destinationRanges) == [$r])' <<< "$now" > /dev/null || { echo "OPEN: someone changed the rule $name. Delete it, and run this again" >&2; failed=1; }
}
while read -r url stack; do
  project=${url#*/projects/}; project=${project%%/*}
  for direction in INGRESS EGRESS; do
    rule "$project" "${url##*/}" "$direction" 0.0.0.0/0
    [[ $stack != *IPV6* ]] || rule "$project" "${url##*/}" "$direction" ::/0
  done
done < <(jq -r '.networkInterfaces[] | "\(.network) \(.stackType // "IPV4_ONLY")"' <<< "$vm" | sort -u)
try gcloud compute instances add-tags "$VM" --zone "$ZONE" --tags ir-contain
try gcloud compute instances update "$VM" --zone "$ZONE" --deletion-protection
off=no; if is_off "$state"; then off=yes; fi
fresh=no      # yes when copies from an earlier run don't count
now_off() { is_off "$(look | jq -r .status)"; }
turn_off() {
  [ "$off" = no ] || return 0
  if ! gcloud compute instances "$AFTER" "$VM" --zone "$ZONE" ${ssd[@]+"${ssd[@]}"} > /dev/null; then
    echo "FAILED: gcloud compute instances $AFTER" >&2; failed=1
    [ "${#ssd[@]}" = 0 ] || echo "  If Google can't keep the data on the Local SSD of this machine, it refuses this every time, and the machine stays on. The page says what to do then." >&2
  elif again now_off; then off=yes; fresh=yes
  else echo "STILL ON: $VM" >&2; failed=1; fi
}
# Suspending comes before the copies, which can take long, because it ends open connections. A shutdown can still change the disks, so stop comes after them
[ "$AFTER" != suspend ] || turn_off
[ "$AFTER" != stop ] || [ "$off" = yes ] || fresh=yes
# So a copy from while it ran doesn't stand in for one of the frozen machine, or for the last one before it is switched off
stamp=$(date -u +%Y%m%d-%H%M%S)
while read -r disk; do
  key=$disk; [ "$off" = no ] || key="$disk off"
  case $disk in */regions/*) where=(--region "$(cut -d/ -f9 <<< "$disk")") ;; *) where=(--zone "$ZONE") ;; esac
  name="ir-$stamp-$(cksum <<< "$disk" | cut -d' ' -f1)"
  old=''; [ "$fresh" = yes ] || old=$(jq -r --arg d "$key" '.copies[$d] // empty' "$file")
  if [ -n "$old" ] && [ "$(gcloud compute snapshots describe "$old" --format 'value(status)' 2> /dev/null)" = READY ]; then echo "Copy of disk ${disk##*/} from an earlier run: $old"; continue; fi
  if gcloud compute disks snapshot "${disk##*/}" "${where[@]}" --snapshot-names "$name" --format json > /dev/null; then
    echo "Copy of disk ${disk##*/}: $name"
    record=$(jq --arg d "$key" --arg n "$name" '.copies[$d] = $n' "$file") && echo "$record" > "$file"
  else echo "FAILED: disk ${disk##*/} was not copied" >&2; failed=1; fi
done < <(jq -r '.disks[] | select(.type == "PERSISTENT") | .source' <<< "$vm")
[ "$AFTER" != stop ] || turn_off
tagged() { look | jq -e 'any(.tags.items[]?; . == "ir-contain")' > /dev/null; }
again tagged || { echo "STILL OPEN: the tag isn't on $VM" >&2; failed=1; }
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
echo "$VM is isolated. The record for undo is $PWD/$file"
[ "$AFTER" != leave ] || echo "Connections that were open stay open, and it can still ask Google for tokens. Run this again with AFTER=suspend to end both."
)
