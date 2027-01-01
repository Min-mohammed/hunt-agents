---
id: sweep
path: /reference/sweep
title: "Sweep for persistence: what they left behind"
nav: Sweep for persistence
also: Look for what they left behind
group: Check and recover
desc: "The places that nobody thinks of: remote access, data copies, device management, mail, sharing and billing. Check each one before you open up again."
---

The attack pages follow the attacker. This page goes the other way: it visits every service that can bring them back, whether or not you saw them there. Start once they are [shut out](#/first15), and finish before you [restore normal operations](#/recover). It follows the control phase of Microsoft's guidance.[^ms-contain]

If you disabled the command-line clients with [K4](#/k4/tools), turn on the ones you need for this page, or use the portals.

Ask the same two questions everywhere. Who has access that they shouldn't? What changed since the first bad event?

:::step changes | List what was built or changed in Azure | 15 min | Nothing. This is a check | readonly
```azurecli risk=readonly title="Changes to machines, networks, access paths and data services"
SINCE="2026-12-01T00:00:00Z"
OUT="changes-$(date -u +%Y%m%dT%H%M%SZ).tsv"; N=0
while :; do
  PAGE=$(az graph query --management-groups "{{TENANT_ID}}" --first 1000 --skip "$N" -q "
resourcechanges
| extend at = todatetime(properties.changeAttributes.timestamp), change = tostring(properties.changeType),
         resourceType = tolower(tostring(properties.targetResourceType)), changedBy = tostring(properties.changeAttributes.changedBy)
| where at > todatetime('$SINCE')
| where resourceType in ('microsoft.network/bastionhosts', 'microsoft.network/networksecuritygroups', 'microsoft.network/publicipaddresses',
    'microsoft.network/virtualnetworkgateways', 'microsoft.network/virtualnetworks', 'microsoft.compute/virtualmachines', 'microsoft.compute/virtualmachinescalesets',
    'microsoft.compute/snapshots', 'microsoft.compute/disks', 'microsoft.hybridcompute/machines', 'microsoft.hybridcompute/machines/extensions',
    'microsoft.datafactory/factories', 'microsoft.storage/storageaccounts', 'microsoft.recoveryservices/vaults', 'microsoft.managedidentity/userassignedidentities')
| project at, change, resourceType, changedBy, target = tostring(properties.targetResourceId)
| order by at desc, target asc" --query "data" -o json) && COUNT=$(jq length <<<"$PAGE") && [ -n "$COUNT" ] || { echo "FAILED after $N rows. The list is NOT complete"; break; }
  [ "$COUNT" -eq 0 ] && { echo "All $N changes are in $OUT"; break; }
  jq -r '.[] | [.at, .change, .resourceType, .changedBy, .target] | @tsv' <<<"$PAGE" | tee -a "$OUT"
  N=$((N + COUNT))
done
```

Azure hands out at most 1,000 rows at a time,[^arg-paging] so the script asks again until nothing is left. The other lists on this page ask only once. If one of them has 1,000 rows, run its query again with `--skip 1000`, then `--skip 2000`, and so on. The Bastion and Data Factory lists save a file for the script below them. Run that script before you ask for the next 1,000.

[Scenario 8, step 6](#/s8/others) does the same for services that run code, such as Automation and App Service. Change records go back 14 days.[^arg-14days] Use the Activity Log for anything older.
:::

:::step root | Check who holds roles above everything | 10 min | Rights that every subscription inherits | readonly
A Key Vault role such as Key Vault Administrator at the root opens every vault that uses Azure roles,[^kv-roles] as far as the vault's network rules allow. No app needs that.

```azurecli risk=readonly title="Roles at the root scope and on the tenant root group"
for SCOPE in "/" "/providers/Microsoft.Management/managementGroups/{{TENANT_ID}}"; do
  az role assignment list --scope "$SCOPE" \
    --query "[].{role:roleDefinitionName, principal:principalName, kind:principalType, scope:scope, assignment:id}" -o json || echo "FAILED: could not read the roles at $SCOPE. The list is NOT complete" >&2
done | jq -rs 'add | unique_by(.assignment) | sort_by(.role)[] | [.role, .kind, .principal, .scope, .assignment] | @tsv' | tee root-roles.tsv
```

That list shows the roles that work now. Someone can also be **eligible** for a role: they don't have it, but they can switch it on when they like.[^pim-rbac] List those too:

```azurecli risk=readonly title="Who can switch on a role at the root scope or on the tenant root group"
URL="https://management.azure.com/providers/Microsoft.Management/managementGroups/{{TENANT_ID}}/providers/Microsoft.Authorization/roleEligibilityScheduleInstances?api-version=2020-10-01&\$filter=atScope()"
: > root-eligible.tsv
while [ -n "$URL" ]; do
  PAGE=$(az rest --method get --url "$URL" -o json) || { echo "FAILED. The list is NOT complete"; break; }
  jq -r '.value[].properties | [.expandedProperties.roleDefinition.displayName, .principalType, .expandedProperties.principal.displayName, .scope, .endDateTime] | @tsv' <<<"$PAGE" | tee -a root-eligible.tsv
  URL=$(jq -r '.nextLink // empty' <<<"$PAGE")
  [ -z "$URL" ] && echo "End of the list: $(wc -l < root-eligible.tsv) eligible"
done
```

Look first for Owner, Contributor, User Access Administrator, **Key Vault Administrator** and **Key Vault Secrets User**. You need [root access](#/k6/elevate) to see the first scope. Remove what you can't explain with `az role assignment delete --ids`. Remove an eligible one in the Entra admin center, under **Privileged Identity Management**, **Azure resources**. Then give the role back on one vault or resource group if something needs it.
:::

:::step billing | Check who can spend and create subscriptions | 10 min | New subscriptions on your bill, out of sight | readonly
Billing roles sit above Azure roles and don't show up in any role list.

```azurecli risk=readonly title="Who holds a role on your billing accounts"
pages() {   # every page of a list, one line for each item. Fails if a page is missing
  local URL="https://management.azure.com$1" PAGE
  while [ -n "$URL" ]; do
    PAGE=$(az rest --method get --url "$URL" -o json </dev/null) && jq -ce '.value | arrays' <<<"$PAGE" >/dev/null || return 1
    jq -c '.value[]' <<<"$PAGE"; URL=$(jq -r '.nextLink // empty' <<<"$PAGE")
  done
}
B="/providers/Microsoft.Billing/billingAccounts"
ACCOUNTS=$(pages "$B?api-version=2024-04-01") || echo "FAILED. The list of billing accounts is NOT complete"
[ -n "$ACCOUNTS" ] || echo "No billing account came back"
jq -r '.name' <<<"$ACCOUNTS" | while read -r ACCOUNT; do
  echo "== $ACCOUNT (principal, email, role, since)"
  ROLES=$(pages "$B/$ACCOUNT/billingRoleAssignments?api-version=2024-04-01") || echo "FAILED. The roles of this account are NOT complete"
  jq -r '.properties | [.principalId, .userEmailAddress, .roleDefinitionId, .createdOn] | @tsv' <<<"$ROLES"
done
```

You see only the billing accounts you have a role on, so run it with the person who owns the contract. The script asks only at the level of the account. With a Microsoft Customer Agreement, roles are also given on billing profiles and invoice sections, and **Azure subscription creator** is given on an invoice section.[^mca-roles] Open **Access control (IAM)** on each of those under **Cost Management + Billing** and read the list there. With an Enterprise Agreement, also check enrollment administrators, department administrators and account owners under **Cost Management + Billing**. Keep these roles to people in finance, with phishing-resistant MFA. Then compare the list of subscriptions with your [saved copy](#/prepare).
:::

:::step bastion | Check Azure Bastion | 10 min | A browser door to your machines, open from anywhere | disruptive
Microsoft has seen attackers set up Bastion hosts of their own for command and control.[^ms-contain] A shareable link is worse: whoever has it reaches the machine's sign-in page without an Azure account.[^bastion-link]

```azurecli risk=readonly title="Every Bastion host in the tenant, and what it allows"
[ -e bastions.json ] && mv bastions.json "bastions-until-$(date -u +%Y%m%dT%H%M%SZ).json"   # the oldest file shows how things were
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources
| where type =~ 'microsoft.network/bastionhosts'
| project name, resourceGroup, subscriptionId, links = tostring(properties.enableShareableLink), tunnels = tostring(properties.enableTunneling),
          files = tostring(properties.enableFileCopy), ipConnect = tostring(properties.enableIpConnect), id
| order by id asc" --query "data" -o json > bastions.json &&
  jq -r '.[] | [.name, .resourceGroup, "links=" + .links, "tunnels=" + .tunnels, "files=" + .files, "ip=" + .ipConnect] | @tsv' bastions.json &&
  echo "$(jq length bastions.json) hosts" || { rm -f bastions.json; echo "FAILED. This doesn't mean that there are no hosts"; }
```

```azurecli risk=disruptive title="Turn off shareable links and tunnels on every host"
jq -r '.[].id' bastions.json | while read -r ID; do
  az resource update --ids "$ID" --set properties.enableShareableLink=false properties.enableTunneling=false properties.enableIpConnect=false </dev/null >/dev/null \
    && echo "tightened $ID" || echo "FAILED $ID"
done
```

`bastions.json` holds the settings from before. After a second run of the first script, look in the oldest `bastions-until-<time>.json`.

Delete a host that nobody can explain, after you've saved its settings and its session logs: `az resource delete --ids "<bastion-id>"`.
:::

:::step arc | Close the path from Azure to your own servers | An hour | Commands sent through Azure Arc to machines in your data center | disruptive
Anyone with the right role in Azure can run code on an Arc machine as SYSTEM or root.

```azurecli risk=readonly title="Every Arc machine, and every extension on it"
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources
| where type =~ 'microsoft.hybridcompute/machines'
| project name, status = tostring(properties.status), os = tostring(properties.osName), agent = tostring(properties.agentVersion), lastSeen = tostring(properties.lastStatusChange), resource = id
| order by status asc, resource asc" --query "data" -o table
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources
| where type =~ 'microsoft.hybridcompute/machines/extensions'
| project extension = name, publisher = tostring(properties.publisher), extensionType = tostring(properties.type), state = tostring(properties.provisioningState), resource = id
| order by resource asc" --query "data" -o table
```

Look for a `CustomScript` extension you didn't deploy, and for machines nobody knows. Remove unknown ones, and those that have been `Disconnected` for weeks.

The switches that matter are on the server. Azure can't turn them back on, not even as Owner.[^arc-ext]

```bash risk=disruptive title="On each Arc server, as administrator or root"
azcmagent config set incomingconnections.enabled false   # no SSH or remote access through Azure
azcmagent config set guestconfiguration.enabled false    # no machine configuration
azcmagent config set extensions.enabled false            # no extensions, so no scripts from Azure
azcmagent config list
```

> [!WARNING]
> The third line also stops the extensions that Azure's extension manager runs itself. The Azure Monitor Agent is one of them, so its logs stop. Extensions with a service of their own can keep running, and nothing is removed.[^arc-ext] If you need the monitoring, leave extensions on and set `extensions.allowlist` to just those that you want. Remove unknown extensions first. Start with domain controllers.
:::

:::step factory | Check Data Factory | 30 min | Pipelines that copy your data out on a schedule | disruptive
A factory has its own identity, stored connections, and agents inside your network. Skip this if you have none. This step finds and stops all of them. If one was changed by the attacker, go on with [scenario 22](#/s22), which takes a single factory apart.

```azurecli risk=readonly title="Every factory, with its triggers and integration runtimes"
pages() {   # every page of a list, one line for each item. Fails if a page is missing
  local URL="https://management.azure.com$1" PAGE
  while [ -n "$URL" ]; do
    PAGE=$(az rest --method get --url "$URL" -o json </dev/null) && jq -ce '.value | arrays' <<<"$PAGE" >/dev/null || return 1
    jq -c '.value[]' <<<"$PAGE"; URL=$(jq -r '.nextLink // empty' <<<"$PAGE")
  done
}
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources | where type =~ 'Microsoft.DataFactory/factories' | project id | order by id asc" --query "data[].id" -o tsv > factories.txt &&
  echo "$(grep -c . factories.txt) factories" || { rm -f factories.txt; echo "FAILED. This doesn't mean that there are no factories"; }
[ -s factories.txt ] && while read -r F; do
  echo "== $F"
  LIST=$(pages "$F/triggers?api-version=2018-06-01") || echo "FAILED. The triggers are NOT complete"
  jq -r '["trigger", .name, .properties.runtimeState] | @tsv' <<<"$LIST"
  LIST=$(pages "$F/integrationRuntimes?api-version=2018-06-01") || echo "FAILED. The runtimes are NOT complete"
  jq -r '["runtime", .name, .properties.type] | @tsv' <<<"$LIST"
done < factories.txt
```

```azurecli risk=disruptive title="Stop every running trigger, and refuse self-hosted runtimes from the public internet"
pages() {   # every page of a list, one line for each item. Fails if a page is missing
  local URL="https://management.azure.com$1" PAGE
  while [ -n "$URL" ]; do
    PAGE=$(az rest --method get --url "$URL" -o json </dev/null) && jq -ce '.value | arrays' <<<"$PAGE" >/dev/null || return 1
    jq -c '.value[]' <<<"$PAGE"; URL=$(jq -r '.nextLink // empty' <<<"$PAGE")
  done
}
[ -s factories.txt ] || echo "factories.txt is missing or empty, so nothing was changed. Run the first script again, and read what it says"
[ -s factories.txt ] && while read -r F; do
  LIST=$(pages "$F/triggers?api-version=2018-06-01") || echo "FAILED to list every trigger of $F. Some may still run"
  jq -r 'select(.properties.runtimeState == "Started") | .name' <<<"$LIST" | while read -r T; do
    az rest --method post --url "https://management.azure.com$F/triggers/$T/stop?api-version=2018-06-01" </dev/null >/dev/null && echo "$F/triggers/$T" >> stopped-triggers.txt && echo "stopped $T" || echo "FAILED $T"
  done
  if ! grep -qF "$F " factories-before.txt 2>/dev/null; then
    WAS=$(az rest --method get --url "https://management.azure.com$F?api-version=2018-06-01" --query "properties.publicNetworkAccess || 'not set'" -o tsv </dev/null)
    [ -n "$WAS" ] && echo "$F $WAS" >> factories-before.txt || { echo "FAILED to read $F, public access left as it was"; continue; }
  fi
  az rest --method patch --url "https://management.azure.com$F?api-version=2018-06-01" --body '{"properties":{"publicNetworkAccess":"Disabled"}}' </dev/null >/dev/null && echo "public access off for self-hosted runtimes: $F" || echo "FAILED $F"
done < factories.txt
```

`stopped-triggers.txt` names every trigger that was stopped, and `factories-before.txt` keeps the earlier public access setting of each factory.

**Undo:** send the same PATCH with the value from `factories-before.txt`. Where it says `not set`, there is no value to put back, and the setting takes only `Enabled` or `Disabled`.[^adf-rest] For each line of `stopped-triggers.txt`, send a POST to the same address with `/start` at the end.[^adf-rest] Read the pipelines first, or you start the attacker's trigger again.

> [!WARNING]
> This doesn't close the factory. The public access setting covers self-hosted runtimes only. Pipelines on Azure's own runtime still run and can still send data out.[^adf-link] A self-hosted runtime that has no private endpoint to the factory can lose its connection.

Stopping a trigger prevents new runs. Don't count on it to end a copy that is under way. [Scenario 22, step 3](#/s22/stop) has a script that cancels the runs of one factory. By hand, open **Monitor**, **Pipeline runs** in the Data Factory studio, and cancel what is in progress.[^adf-cancel]

Then read the pipelines for a destination you don't own. Replace the keys of each self-hosted runtime with `regenerateAuthKey`,[^adf-rest] strip the factory's identity as in [scenario 1, step 2](#/s1/strip), and rotate every credential in its linked services.
:::

:::step intune | Check Intune | 30 min | Software and scripts pushed to every device you own | disruptive
Whoever controls Intune can run a script on every laptop, turn off antivirus or wipe the fleet. Microsoft calls out changes that hit many devices at once.[^ms-contain]

```powershell risk=readonly title="Who has an Intune role, and what changed"
& {
$ErrorActionPreference = 'Stop'
Connect-MgGraph -TenantId '{{TENANT_ID}}' -Scopes 'DeviceManagementRBAC.Read.All', 'DeviceManagementApps.Read.All' -NoWelcome
$base = 'https://graph.microsoft.com/v1.0/deviceManagement/roleAssignments'
$defs = 'https://graph.microsoft.com/v1.0/deviceManagement/roleDefinitions'
function Get-Every($Uri) { while ($Uri) { $page = Invoke-MgGraphRequest -Method GET -Uri $Uri -OutputType PSObject -ErrorAction Stop; $page.value; $Uri = $page.'@odata.nextLink' } }
$members = @{}; Get-Every $base | ForEach-Object { $members[$_.id] = $_.members -join ', ' }
Get-Every $defs | ForEach-Object {
    $role = $_
    Get-Every "$defs/$($role.id)/roleAssignments" | Select-Object @{ n = 'role'; e = { $role.displayName } }, @{ n = 'builtIn'; e = { $role.isBuiltIn } }, @{ n = 'assignment'; e = { $_.displayName } }, @{ n = 'members'; e = { $members[$_.id] } }, id
} | Format-List

$since = '2026-12-01T00:00:00Z'
$next  = "https://graph.microsoft.com/v1.0/deviceManagement/auditEvents?`$filter=activityDateTime gt $since"
$rows  = while ($next) { $page = Invoke-MgGraphRequest -Method GET -Uri $next -OutputType PSObject -ErrorAction Stop; $page.value; $next = $page.'@odata.nextLink' }
$rows | Sort-Object activityDateTime | Select-Object activityDateTime, activityType, componentName, activityResult,
    @{ n = 'who'; e = { if ($_.actor.userPrincipalName) { $_.actor.userPrincipalName } else { $_.actor.applicationDisplayName } } }, @{ n = 'what'; e = { $_.resources.displayName -join ', ' } } |
    Export-Csv '.\intune-changes.csv' -NoTypeInformation
"$(@($rows).Count) changes saved"
}
```

`role` is what the group may do. `assignment` is only a name that somebody typed. A role with `builtIn` False was made in your tenant, so read its permissions too. `members` holds group IDs. The directory role **Intune Administrator** is on top of that, and [scenario 12, step 1](#/s12/roles) lists it.

In the file, look for changes to antivirus and other endpoint security policies, device configuration, platform scripts, remediations, apps, enrollment, and any wipe or retire. Undo them in the Intune admin center. Then turn on **Multi Admin Approval** for scripts and apps, so one stolen account can't do it alone.
:::

:::step defender | Check Defender for Endpoint | 15 min | Your own security tool used as a remote shell | disruptive
Live response opens a shell on a device. Do this in the Defender portal:

1. **Settings**, **Endpoints**, **Roles**, and **Permissions** for unified roles: remove anyone you can't vouch for, above all from roles with live response.
2. **Settings**, **Endpoints**, **Advanced features**: turn off **unsigned script execution** in live response.[^mde-adv] While you're there, check that nobody turned off tamper protection.
3. **Settings**, **Endpoints**, **Indicators** and **Rules**: look for new allow entries, exclusions and suppression rules.
4. **Action center**, **History**: read every live response session and every released file since the first bad event.
5. **Incidents & alerts**: go through all alerts of the period again, including the resolved ones. Someone may have closed them for you.
:::

:::step mailroles | Check who can read everyone's mail and files | 15 min | eDiscovery and Exchange roles, which no Azure list shows | readonly
```powershell risk=readonly title="Members of every Exchange Online and Purview role group"
& {
$ErrorActionPreference = 'Stop'
Connect-ExchangeOnline -ShowBanner:$false -ErrorAction Stop
$out = @(foreach ($g in Get-RoleGroup -ResultSize Unlimited -ErrorAction Stop) { Get-RoleGroupMember -Identity $g.Name -ResultSize Unlimited -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Portal = 'Exchange'; Group = $g.Name; Member = $_.Name; Kind = $_.RecipientType } } })
Disconnect-ExchangeOnline -Confirm:$false

Connect-IPPSSession -ErrorAction Stop
$out += foreach ($g in Get-RoleGroup -ResultSize Unlimited -ErrorAction Stop) { Get-RoleGroupMember -Identity $g.Name -ResultSize Unlimited -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Portal = 'Purview'; Group = $g.Name; Member = $_.Name; Kind = $_.RecipientType } } }
$out += Get-eDiscoveryCaseAdmin -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Portal = 'Purview'; Group = 'eDiscovery Administrator'; Member = $_.Name; Kind = $_.RecipientType } }
Disconnect-ExchangeOnline -Confirm:$false
$out | Tee-Object -Variable roles | Format-Table -AutoSize
$roles | Export-Csv '.\mail-roles.csv' -NoTypeInformation
"$(@($roles).Count) members saved to mail-roles.csv"
}
```

Pay attention to **eDiscovery Manager**, **Organization Management** and anything with impersonation or mailbox import and export. An eDiscovery Administrator can also open every case in the organization,[^edisc] so the script lists them on their own lines.[^edisc-admin] Look for searches and exports that were created in the period, too.
:::

:::step mail | Check the mail flow | 30 min | Mail that leaves, or phishing that gets in | readonly
```powershell risk=readonly title="Forwarding, delegates, rules and connectors"
Connect-ExchangeOnline -ShowBanner:$false
'--- mailboxes that forward'
Get-EXOMailbox -ResultSize Unlimited -Properties ForwardingSmtpAddress, ForwardingAddress | Where-Object { $_.ForwardingSmtpAddress -or $_.ForwardingAddress } | Format-Table UserPrincipalName, ForwardingSmtpAddress, ForwardingAddress
'--- automatic forwarding to the outside. Off is what you want'
Get-HostedOutboundSpamFilterPolicy | Format-Table Name, AutoForwardingMode
'--- transport rules, newest change first'
Get-TransportRule -ResultSize Unlimited | Sort-Object WhenChanged -Descending | Format-Table Name, State, WhenChanged
'--- connectors. EFSkip values make the filter ignore a sender on the way in'
Get-InboundConnector  | Format-List Name, Enabled, WhenChanged, SenderIPAddresses, EFSkipLastIP, EFSkipIPs
Get-OutboundConnector | Format-List Name, Enabled, WhenChanged, SmartHosts, RecipientDomains
'--- people who can open someone else''s mailbox'
Get-EXOMailbox -ResultSize Unlimited | Get-EXOMailboxPermission | Where-Object { $_.User -ne 'NT AUTHORITY\SELF' -and -not $_.IsInherited } |
    Select-Object Identity, User, @{ n = 'AccessRights'; e = { $_.AccessRights -join ', ' } }, Deny | Export-Csv '.\mailbox-delegates.csv' -NoTypeInformation
```

The last line is slow in a large tenant. Start with executives, finance and administrators.

Then open the Defender portal, under **Email & collaboration**:

- **Configuration analyzer**. It shows settings that are weaker than Microsoft's recommendation, and a history of who weakened them.[^conf-analyzer]
- **Enhanced filtering** for connectors. A wrong entry on the skip list hides the real sender.[^efc]
- **Investigations**. Approve or reject what automated investigation left waiting.
- **Reports**: malware that was sent **out** from your tenant, and messages delivered because of an override.
- The list of **priority accounts**. Check that nobody took an executive off it.

Inbox rules live in each mailbox. [Scenario 11, step 6](#/s11/grants) covers them for the people in scope.
:::

:::step sharing | Close open sharing in SharePoint, OneDrive and Teams | 15 min | Links that work for anyone, and chats from strangers | disruptive
Both scripts read the setting first. They leave it alone where it's already stricter. The exception is the list of Teams domains. The script replaces that one, so read the note below it first. If a `before` file is left from another tenant or an older incident, move it away before you run either script.

```powershell risk=disruptive title="SharePoint and OneDrive: no Anyone links, and guests expire"
& {
$ErrorActionPreference = 'Stop'
Connect-SPOService -Url 'https://<tenant>-admin.sharepoint.com'
$now = Get-SPOTenant -ErrorAction Stop
if (-not (Test-Path '.\spo-sharing-before.json')) {
    $now | Select-Object @{ n = 'SharingCapability'; e = { "$($_.SharingCapability)" } }, @{ n = 'OneDriveSharingCapability'; e = { "$($_.OneDriveSharingCapability)" } }, ExternalUserExpirationRequired, ExternalUserExpireInDays |
        ConvertTo-Json | Out-File '.\spo-sharing-before.json' -ErrorAction Stop
} else { 'spo-sharing-before.json exists already. It is your way back, so it was kept.' }
if ("$($now.SharingCapability)" -eq 'ExternalUserAndGuestSharing') { Set-SPOTenant -SharingCapability ExternalUserSharingOnly -ErrorAction Stop }
else { "Sharing is $($now.SharingCapability), so Anyone links are off already. Not changed." }
if (-not $now.ExternalUserExpirationRequired -or $now.ExternalUserExpireInDays -gt 30) { Set-SPOTenant -ExternalUserExpirationRequired $true -ExternalUserExpireInDays 30 -ErrorAction Stop }
else { "Guests expire after $($now.ExternalUserExpireInDays) days already. Not changed." }
Get-SPOTenant | Format-List SharingCapability, OneDriveSharingCapability, ExternalUserExpirationRequired, ExternalUserExpireInDays
}
```

**Undo:** `spo-sharing-before.json` holds the old values. Set them again with `Set-SPOTenant`.

Existing **Anyone** links stop working while this is set. To stop all outside sharing during the incident, use `Disabled`.[^spo-tenant]

```powershell risk=disruptive title="Teams: only the organizations you name, and no private accounts"
& {
$ErrorActionPreference = 'Stop'
Connect-MicrosoftTeams
$now = Get-CsTenantFederationConfiguration -ErrorAction Stop
if (-not (Test-Path '.\teams-federation-before.json')) { $now | ConvertTo-Json -Depth 6 | Out-File '.\teams-federation-before.json' -ErrorAction Stop }
else { 'teams-federation-before.json exists already. It is your way back, so it was kept.' }
Set-CsTenantFederationConfiguration -AllowTeamsConsumer $false -AllowTeamsConsumerInbound $false -ErrorAction Stop
if ($now.AllowFederatedUsers) {
    $list = New-Object Collections.Generic.List[String]
    '<partner-domain>' | ForEach-Object { $list.Add($_) }
    Set-CsTenantFederationConfiguration -AllowedDomainsAsAList $list -ErrorAction Stop
} else { 'Chats with other organizations are off already. Not changed.' }
Get-CsTenantFederationConfiguration | Format-List AllowFederatedUsers, AllowedDomains, AllowTeamsConsumer, AllowTeamsConsumerInbound
}
```

**Undo:** `teams-federation-before.json` holds the old settings. Set them again with `Set-CsTenantFederationConfiguration`.

The list replaces the one that was there, so if yours is already shorter, name only those domains.[^teams-fed] Fake help desk calls from an outside tenant are a common way in, so do this even if nothing points to Teams.
:::

## Prove it

- [ ] Every step above has a name, a time and a result next to it, including "we don't have this service".
- [ ] Nothing in the lists is unexplained. "Probably fine" counts as unexplained.
- [ ] The first script on this page, run again a day later, shows only your own changes.
- [ ] The [Azure and Entra undo watches](#/prove) stayed empty.
