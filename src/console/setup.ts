import { DEVICE_SCOPES, READ_SCOPES, RULE_SCOPE, WRITE_SCOPES } from './scopes';
import type { Mode } from './types';

/** The script a customer runs once, in Azure Cloud Shell. It creates the app that the console signs in with. There is no secret, because none is needed. */
export function setupScript(mode: Mode, url: string): string {
  const scopes = [...READ_SCOPES, ...(mode === 'contain' ? [...WRITE_SCOPES, RULE_SCOPE] : [])], cut = mode === 'contain', n = scopes.length + 2;
  return `# Hunt ARTEX Console: create your own app registration. Azure Cloud Shell (Bash), signed in as Cloud Application Administrator or higher
# Safe to run again. To remove the app: az ad app delete --id <App ID>. It stays under Deleted applications for 30 days
set -euo pipefail
NAME="Hunt ARTEX Console${mode === 'hunt' ? ' (hunt only)' : ''}"
URL="${url}"
SCOPES="${scopes.join(' ')}"
GRAPH=00000003-0000-0000-c000-000000000000 ARM=797f4846-ba00-4fd7-ba43-dac1f8f63013 LOGS=ca7f3f0b-7d91-482c-8e09-c5d840d0eac5${cut ? `
DEFENDER=fc780465-2017-40d4-a0c5-307022471b92 DEVICES="${DEVICE_SCOPES.join(' ')}"` : ''}

# 1. The three Microsoft services it talks to. Some tenants don't have all of them registered yet
for API in $GRAPH $ARM $LOGS; do az ad sp show --id $API -o none 2>/dev/null || az ad sp create --id $API -o none; done
${cut ? `# Defender for Endpoint, to isolate devices. A tenant without it goes on without that
az ad sp show --id $DEFENDER -o none 2>/dev/null || az ad sp create --id $DEFENDER -o none 2>/dev/null || DEFENDER=
` : ''}want() { az ad sp show --id "$1" -o json | jq --arg want "$2" '($want | split(" ")) as $w | {resourceAppId: .appId, resourceAccess: [.oauth2PermissionScopes[] | select(.value | IN($w[])) | {id, type: "Scope"}]}'; }
{ want $GRAPH "$SCOPES"; want $ARM user_impersonation; want $LOGS Data.Read;${cut ? ' if [ -n "$DEFENDER" ]; then want $DEFENDER "$DEVICES"; fi;' : ''} } | jq -s . > hunt-agents-access.json
FOUND=$(jq '[.[].resourceAccess[]] | length' hunt-agents-access.json)
NEED=${cut ? `$([ -n "$DEFENDER" ] && echo ${n + DEVICE_SCOPES.length} || echo ${n})` : n}
[ "$FOUND" = "$NEED" ] || { echo "Only $FOUND of $NEED permissions exist in this tenant. Nothing was created."; exit 1; }

# 2. The app: this tenant only, a browser app without a secret
APP=$(az ad app create --display-name "$NAME" --sign-in-audience AzureADMyOrg --required-resource-accesses @hunt-agents-access.json --query appId -o tsv)
OBJ=$(az ad app show --id "$APP" --query id -o tsv)
# Sign-in addresses that are already there stay, so that a colleague who uses another one isn't shut out
SPA=$(az ad app show --id "$APP" --query spa.redirectUris -o json | jq -nc --arg url "$URL" '{spa: {redirectUris: (([inputs][0] // []) + [$url] | unique)}}')
az rest --method PATCH --url "https://graph.microsoft.com/v1.0/applications/$OBJ" --headers Content-Type=application/json --body "$SPA"
SP=$(az ad sp show --id "$APP" --query id -o tsv 2>/dev/null || az ad sp create --id "$APP" --query id -o tsv)

# 3. Only people you assign can sign in to it. You are the first
az rest --method PATCH --url "https://graph.microsoft.com/v1.0/servicePrincipals/$SP" --headers Content-Type=application/json --body '{"appRoleAssignmentRequired":true}'
ME=$(az ad signed-in-user show --query id -o tsv)
IN=$(az rest --url "https://graph.microsoft.com/v1.0/servicePrincipals/$SP/appRoleAssignedTo" --query "length(value[?principalId=='$ME'])" -o tsv)
[ "$IN" != 0 ] || az rest --method POST --url "https://graph.microsoft.com/v1.0/servicePrincipals/$SP/appRoleAssignedTo" --headers Content-Type=application/json -o none \\
  --body "{\\"principalId\\":\\"$ME\\",\\"resourceId\\":\\"$SP\\",\\"appRoleId\\":\\"00000000-0000-0000-0000-000000000000\\"}"

# 4. Approve the permissions. The app never gets more than the person who is signed in to it has
az ad app permission grant --id "$APP" --api $GRAPH --scope $SCOPES -o none
az ad app permission grant --id "$APP" --api $ARM --scope user_impersonation -o none
az ad app permission grant --id "$APP" --api $LOGS --scope Data.Read -o none
${cut ? `if [ -n "$DEFENDER" ]; then az ad app permission grant --id "$APP" --api $DEFENDER --scope $DEVICES -o none; else echo "This tenant has no Defender for Endpoint, so the console can't isolate devices here."; fi
` : ''}
echo; echo "Tenant ID:  $(az account show --query tenantId -o tsv)"; echo "App ID:     $APP"
echo "Sign-in addresses, which should all be yours: $(jq -r '.spa.redirectUris | join(" ")' <<<"$SPA")"
echo "Give a colleague access: Entra admin center, Enterprise apps, $NAME, Users and groups"`;
}
