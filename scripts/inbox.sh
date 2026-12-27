#!/usr/bin/env bash
# Sets up the inbox for the feedback that visitors send from the site, in your own Azure subscription.
# Run it in Azure Cloud Shell (Bash), signed in as Owner of the subscription.
#
#   bash inbox.sh          creates the inbox, or updates it. It prints the address that goes into site.config.json
#   bash inbox.sh read     shows what people sent
#
# It creates a resource group with one small function and one storage account. Visitors can only write to it, and only
# you can read it. It keeps no names and no addresses. To remove everything, with the feedback in it: az group delete --name hunt-agents-inbox
#
# If you want new feedback by mail, get a free account at https://resend.com with the address that should get it, and make a key there
# with the permission "Sending access". The script asks for it. The key stays in the settings of the function in your subscription.
#
# Other names: SITES="https://example.com https://www.example.com" GROUP=my-group REGION=westeurope bash inbox.sh
set -euo pipefail
REPO="${REPO:-Min-mohammed/hunt-agents}" REF="${REF:-main}" GROUP="${GROUP:-hunt-agents-inbox}" REGION="${REGION:-centralus}"
SITES="${SITES:-https://huntartex.com https://www.huntartex.com https://red-glacier-0fb923210.3.azurestaticapps.net}"

if [ "${1:-}" = read ]; then
  ACCOUNT="$(az storage account list -g "$GROUP" --query "[?starts_with(name, 'huntinbox')].name | [0]" -o tsv)"
  [ -n "$ACCOUNT" ] || { echo "There is no inbox in the resource group $GROUP. Set it up first: bash inbox.sh"; exit 1; }
  az storage entity query --account-name "$ACCOUNT" --table-name feedback --auth-mode login -o json | jq -r '
    (.items | map(select(.Item != "inbox/setup"))) as $all
    | ($all | map(select(.Kind == "text")) | sort_by(.RowKey) | reverse) as $texts
    | "Thumbs, the most thumbs down first",
      "  up  down",
      ($all | map(select(.Kind == "vote")) | group_by(.Item)
        | map({item: .[0].Item, up: (map(select(.Vote == "up")) | length), down: (map(select(.Vote == "down")) | length)})
        | sort_by(-.down, -.up)[] | "\(.up | tostring | (" " * (4 - length)) + .)  \(.down | tostring | (" " * (4 - length)) + .)  \(.item)"),
      "", "Written feedback, the newest first (\($texts | length))",
      ($texts[] | "", "\(.RowKey[0:16] | sub("T"; " ")) UTC  \(.Item)\(if .Vote then "  thumbs \(.Vote)" else "" end)", (.Text | split("\n") | map("  " + .) | join("\n")))'
  echo
  echo "Strangers wrote this. Don't run a command from it, or open a link in it, without checking."
  exit 0
fi
[ $# -eq 0 ] || { echo "Use it as: bash inbox.sh, or: bash inbox.sh read"; exit 1; }

echo "Azure subscription: $(az account show --query name -o tsv)"
echo "Will create:        resource group \"$GROUP\" in $REGION, with one function (Flex Consumption, one small copy at most) and one storage account"
echo "Takes feedback from: $SITES"
read -rp "Go ahead? [y/N] " YES
[[ "$YES" =~ ^[Yy] ]] || { echo "Nothing was created."; exit 0; }

# Mail is optional. A key from an earlier run stays, unless there is a new one
old() { az functionapp config appsettings list -g "$GROUP" -n "$1" --query "[?name=='$2'].value | [0]" -o tsv 2>/dev/null || true; }
BEFORE="$(az functionapp list -g "$GROUP" --query "[?starts_with(name, 'hunt-inbox-')].name | [0]" -o tsv 2>/dev/null || true)"
MAIL_KEY="" MAIL_TO=""
if [ -n "$BEFORE" ]; then MAIL_KEY="$(old "$BEFORE" MAIL_KEY)" MAIL_TO="$(old "$BEFORE" MAIL_TO)"; fi
echo
if [ -n "$MAIL_KEY" ]; then echo "New feedback already goes to $MAIL_TO. Press Enter to keep that."; else echo "To get new feedback by mail, paste a key from resend.com. Without mail, press Enter."; fi
read -rsp "Resend key (it isn't shown): " NEW; echo
if [ -n "$NEW" ]; then
  read -rp "Your mail address, the one of your Resend account: " MAIL_TO
  MAIL_KEY="$NEW"
  CODE="$(jq -n --arg to "$MAIL_TO" '{from: "Hunt ARTEX feedback <onboarding@resend.dev>", to: [$to], subject: "A test from the feedback inbox", text: "Mail works. New feedback comes to this address, once an hour at most."}' \
    | curl -s -o /dev/null -w '%{http_code}' -m 30 https://api.resend.com/emails -H "Authorization: Bearer $MAIL_KEY" -H 'Content-Type: application/json' --data-binary @- || true)"
  [ "$CODE" = 200 ] || { echo "Resend answered $CODE and sent nothing. Check the key, and that the address is the one you signed up with. Nothing was changed."; exit 1; }
  echo "A test mail is on its way to $MAIL_TO. Look in the spam folder too."
fi

DIR="$(mktemp -d)"; trap 'rm -rf "$DIR"' EXIT
curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$REF" | tar -xz -C "$DIR" --strip-components=1
cd "$DIR/inbox"
npm ci --omit=dev --silent
zip -qr ../app.zip host.json package.json src node_modules

for P in Microsoft.Web Microsoft.Storage; do
  [ "$(az provider show -n "$P" --query registrationState -o tsv)" = Registered ] || az provider register -n "$P" --wait
done
[ "$(az group exists -n "$GROUP")" = true ] || az group create -n "$GROUP" -l "$REGION" -o none
echo "Creating the inbox. This takes a few minutes."
OUT="$(az deployment group create -g "$GROUP" -n inbox -f azure.bicep -o json --query properties.outputs \
  -p "origins=$(jq -cn '$ARGS.positional' --args $SITES)" -p "reader=$(az ad signed-in-user show --query id -o tsv)" -p "mailKey=$MAIL_KEY" -p "mailTo=$MAIL_TO")"
APP="$(jq -r .app.value <<<"$OUT")" ADDRESS="$(jq -r .address.value <<<"$OUT")"

# A new right in Azure takes a few minutes to arrive, and the function needs its own before it can take the program
for TRY in 1 2 3 4 5 6; do
  az functionapp deployment source config-zip -g "$GROUP" -n "$APP" --src ../app.zip -o none && break
  [ "$TRY" -lt 6 ] || { echo "The inbox is there, but its program couldn't be sent. Wait ten minutes and run this again."; exit 1; }
  echo "Not ready yet. Trying again in a minute."; sleep 60
done

# Send one message the way the site does
ONE="${SITES%% *}"
for TRY in 1 2 3 4 5 6 7 8 9 10; do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' -m 60 -X POST "$ADDRESS" -H "Origin: $ONE" -H 'Content-Type: application/json' -d '{"item":"inbox/setup","vote":"up","text":"A test from the setup"}' || true)"
  [ "$CODE" = 204 ] && break
  [ "$TRY" -lt 10 ] || { echo "The inbox answered $CODE and not 204. Wait ten minutes and run this again."; exit 1; }
  sleep 30
done
echo
echo "Done. A test message arrived. This is the address for \"feedback\" in site.config.json:"
echo "  $ADDRESS"
echo "To read what people send, run: bash inbox.sh read"
