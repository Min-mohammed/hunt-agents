#!/usr/bin/env bash
# Puts the console on a web address of your own, in your Azure subscription. Run it in Azure Cloud Shell (Bash).
#
# It creates a resource group and one Azure Static Web App on the Free plan, and gives your GitHub repository
# the key it needs to send new versions there. From then on, every push to main updates the site.
# Safe to run again. To remove everything it made: az group delete --name hunt-agents
#
# Other names: REPO=me/hunt-agents GROUP=my-group NAME=my-site REGION=westeurope bash azure.sh
# Regions: centralus, eastus2, westus2, westeurope, eastasia
set -euo pipefail
REPO="${REPO:-Min-mohammed/hunt-agents}" GROUP="${GROUP:-hunt-agents}" NAME="${NAME:-hunt-agents}" REGION="${REGION:-centralus}"

echo "Azure subscription: $(az account show --query name -o tsv)"
echo "Will create:        resource group \"$GROUP\" and static web app \"$NAME\" (Free plan) in $REGION"
echo "GitHub repository:  $REPO"
read -rp "Go ahead? [y/N] " YES
[[ "$YES" =~ ^[Yy] ]] || { echo "Nothing was created."; exit 0; }

# 1. GitHub first, so that nothing is left half done in Azure if this account can't change the repository
gh auth status -h github.com >/dev/null 2>&1 || gh auth login -h github.com -p https -w
[ "$(gh api "repos/$REPO" --jq .permissions.admin)" = true ] || { echo "This GitHub account can't add a secret to $REPO. Nothing was created."; exit 1; }

# 2. The site
[ "$(az provider show -n Microsoft.Web --query registrationState -o tsv)" = Registered ] || az provider register -n Microsoft.Web --wait
[ "$(az group exists -n "$GROUP")" = true ] || az group create -n "$GROUP" -l "$REGION" -o none
az staticwebapp show -n "$NAME" -g "$GROUP" -o none 2>/dev/null || az staticwebapp create -n "$NAME" -g "$GROUP" -l "$REGION" --sku Free -o none

# 3. The key goes straight from Azure to GitHub. It isn't shown or saved here
KEY="$(az staticwebapp secrets list -n "$NAME" -g "$GROUP" --query properties.apiKey -o tsv)"
[ -n "$KEY" ] || { echo "Azure gave no deployment key. The site exists but is empty. Run this again."; exit 1; }
gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN -R "$REPO" <<<"$KEY"
unset KEY

# 4. Build and send
gh workflow run build.yml -R "$REPO" --ref main
echo
echo "Done. GitHub is building the site now, which takes a few minutes: https://github.com/$REPO/actions"
echo "Then it is at:  https://$(az staticwebapp show -n "$NAME" -g "$GROUP" --query defaultHostname -o tsv)/"
