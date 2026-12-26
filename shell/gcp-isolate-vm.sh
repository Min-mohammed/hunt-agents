(
RUN=no                       # no only shows. yes isolates it. undo puts it back
AFTER=leave                  # leave: it keeps running. suspend: freeze it with its memory, for up to 60 days. stop: switch it off, memory is lost
PROJECT='{{GCP_PROJECT}}'
ZONE='{{GCP_ZONE}}'          # like us-central1-a
VM='{{GCP_VM}}'

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_PROJECT=$PROJECT
stop() { echo "STOPPED, nothing was changed. $*" >&2; exit 1; }
again() { for _ in 1 2 3 4 5; do if "$@"; then return; fi; sleep 3; done; return 1; }      # the cloud can go on showing the old state for some seconds
case $RUN in no | yes | undo) ;; *) stop "RUN has to be no, yes or undo." ;; esac
case $AFTER in leave | suspend | stop) ;; *) stop "AFTER has to be leave, suspend or stop." ;; esac
look() { gcloud compute instances describe "$VM" --zone "$ZONE" --format json; }
vm=$(look) || stop "There is no $VM in $ZONE."
state=$(jq -r .status <<< "$vm")
file="before-$VM-$ZONE.json"
maker=$(jq -r '[.metadata.items[]? | select(.key == "created-by") | .value][0] // ""' <<< "$vm")
case $maker in */regions/*) where="--region $(sed 's,.*/regions/,,; s,/.*,,' <<< "$maker")" ;; *) where="--zone $ZONE" ;; esac
maker=${maker##*/}
# The label stays on a machine that has left its group, so ask the group
# shellcheck disable=SC2086
if [ -z "$maker" ]; then grouped=no
elif members=$(gcloud compute instance-groups managed list-instances "$maker" $where --format json 2> /dev/null); then grouped=$(jq -r --arg v "$VM" 'if any(.[]; .instance | endswith("/" + $v)) then "yes" else "no" end' <<< "$members")
else grouped=unknown; fi
leave="gcloud compute instance-groups managed abandon-instances $maker --instances $VM $where"
echo "$VM, $state, made $(jq -r .creationTimestamp <<< "$vm")"
jq -r '(.networkInterfaces[] | "  \(.networkIP) \(.accessConfigs[0].natIP // "") on \(.network | split("/") | last)"), "  tags: \(.tags.items // [] | join(" "))", (.serviceAccounts[]? | "  runs as \(.email). Cut that account as well, because its token works from anywhere")' <<< "$vm"
case $grouped in
  yes) echo "  belongs to instance group $maker, which can delete it, and Google can't protect it there. First run: $leave" ;;
  unknown) echo "  was made by instance group $maker, which can't be read. If it still belongs to it, first run: $leave" ;;
esac
if [ "$RUN" = no ]; then echo "Practice run. RUN=yes would close its network, protect it from deletion and copy its disks."; exit; fi

failed=0
try() { "$@" > /dev/null || { echo "FAILED: ${*:1:4}" >&2; failed=1; }; }
if [ "$RUN" = yes ] && [ "$grouped" = yes ]; then stop "Take $VM out of its group first. Otherwise the group sees that it doesn't answer, and deletes it with the evidence. Run: $leave"; fi
if [ "$RUN" = undo ]; then
  [ -s "$file" ] || stop "There is no $file here, so there's no record of how it was."
  if [ "$(jq -r .state "$file")" = RUNNING ]; then case $state in SUSPENDED) try gcloud compute instances resume "$VM" --zone "$ZONE" ;; TERMINATED) try gcloud compute instances start "$VM" --zone "$ZONE" ;; esac; fi
  [ "$(jq -r .protected "$file")" = true ] || try gcloud compute instances update "$VM" --zone "$ZONE" --no-deletion-protection
  [ "$(jq -r .tagged "$file")" = true ] || try gcloud compute instances remove-tags "$VM" --zone "$ZONE" --tags ir-contain
  [ "$failed" = 0 ] || exit 1
  mv "$file" "$file.undone-$(date -u +%Y%m%d-%H%M%S)"      # the next incident starts a new record
  echo "$VM is back as it was. The copies of its disks are still there, and so are the two firewall rules, which now apply to nothing."
  exit
fi
[ -s "$file" ] || jq '{state: .status, protected: (.deletionProtection // false), tagged: any(.tags.items[]?; . == "ir-contain")}' <<< "$vm" > "$file"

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
stamp=$(date -u +%Y%m%d-%H%M%S)
while read -r disk; do
  case $disk in */regions/*) where=(--region "$(cut -d/ -f9 <<< "$disk")") ;; *) where=(--zone "$ZONE") ;; esac
  name="ir-$stamp-$(cksum <<< "$disk" | cut -d' ' -f1)"
  if gcloud compute disks snapshot "${disk##*/}" "${where[@]}" --snapshot-names "$name" --format json > /dev/null; then echo "Copy of disk ${disk##*/}: $name"; else echo "FAILED: disk ${disk##*/} was not copied" >&2; failed=1; fi
done < <(jq -r '.disks[] | select(.type == "PERSISTENT") | .source' <<< "$vm")
if [ "$state" = RUNNING ] && [ "$AFTER" != leave ]; then try gcloud compute instances "$AFTER" "$VM" --zone "$ZONE"; fi
tagged() { look | jq -e 'any(.tags.items[]?; . == "ir-contain")' > /dev/null; }
again tagged || { echo "STILL OPEN: the tag isn't on $VM" >&2; failed=1; }
[ "$failed" = 0 ] || { echo "Not finished. Look at the lines above, and run it again." >&2; exit 1; }
echo "$VM is isolated. The record for undo is $PWD/$file"
[ "$AFTER" != leave ] || echo "Connections that were open stay open, and it can still ask Google for tokens. Run this again with AFTER=suspend to end both."
)
