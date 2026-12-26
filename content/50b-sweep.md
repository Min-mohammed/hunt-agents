---
id: sweep
path: /reference/sweep
title: Look for what they left behind
nav: Look for what they left behind
group: Check and recover
desc: "The places that nobody thinks of: remote access, data copies, device management, mail, sharing and billing. Check each one before you open up again."
---

The attack pages follow the attacker. This page goes the other way: it visits every service that can bring them back, whether or not you saw them there. Start once they are [shut out](#/first15), and finish before you [go back to normal](#/recover). It follows the control phase of Microsoft's DART guidance.[^dart]

If you disabled the command-line clients with [K4](#/k4/tools), turn on the ones you need for this page, or use the portals.

Ask the same two questions everywhere. Who has access that they shouldn't? What changed since the first bad event?

:::step changes | List what was built or changed in Azure | 15 min | Nothing. This is a check | readonly
```azurecli risk=readonly title="Changes to machines, networks, access paths and data services"
SINCE="2026-12-01T00:00:00Z"
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resourcechanges
| extend at = todatetime(properties.changeAttributes.timestamp), change = tostring(properties.changeType),
         resourceType = tolower(tostring(properties.targetResourceType)), changedBy = tostring(properties.changeAttributes.changedBy)
| where at > todatetime('$SINCE')
| where resourceType in ('microsoft.network/bastionhosts', 'microsoft.network/networksecuritygroups', 'microsoft.network/publicipaddresses',
    'microsoft.network/virtualnetworkgateways', 'microsoft.network/virtualnetworks', 'microsoft.compute/virtualmachines', 'microsoft.compute/virtualmachinescalesets',
    'microsoft.compute/snapshots', 'microsoft.compute/disks', 'microsoft.hybridcompute/machines', 'microsoft.hybridcompute/machines/extensions',
    'microsoft.datafactory/factories', 'microsoft.storage/storageaccounts', 'microsoft.recoveryservices/vaults', 'microsoft.managedidentity/userassignedidentities')
| project at, change, resourceType, changedBy, target = tostring(properties.targetResourceId)
| order by at desc" --query "data" -o table
```

[Scenario 8, step 6](#/s8/others) does the same for services that run code, such as Automation and App Service. Change records go back 14 days.[^arg-14days] Use the Activity Log for anything older.
:::

:::step root | Check who holds roles above everything | 10 min | Rights that every subscription inherits | readonly
A Key Vault role at the root opens every vault in the tenant. No app needs that.

```azurecli risk=readonly title="Roles at the root scope and on the tenant root group"
for SCOPE in "/" "/providers/Microsoft.Management/managementGroups/{{TENANT_ID}}"; do
  az role assignment list --scope "$SCOPE" \
    --query "[].{role:roleDefinitionName, principal:principalName, kind:principalType, scope:scope, assignment:id}" -o json
done | jq -rs 'add | unique_by(.assignment) | sort_by(.role)[] | [.role, .kind, .principal, .scope, .assignment] | @tsv' | tee root-roles.tsv
```

Look first for Owner, Contributor, User Access Administrator, **Key Vault Administrator** and **Key Vault Secrets User**. You need [root access](#/k6/elevate) to see the first scope. Remove what you can't explain with `az role assignment delete --ids`, and give the role back on one vault or resource group if something needs it.
:::

:::step billing | Check who can spend and create subscriptions | 10 min | New subscriptions on your bill, out of sight | readonly
Billing roles sit above Azure roles and don't show up in any role list.

```azurecli risk=readonly title="Who holds a role on your billing accounts"
B="https://management.azure.com/providers/Microsoft.Billing/billingAccounts"
az rest --method get --url "$B?api-version=2024-04-01" --query "value[].name" -o tsv | while read -r ACCOUNT; do
  echo "== $ACCOUNT"
  az rest --method get --url "$B/$ACCOUNT/billingRoleAssignments?api-version=2024-04-01" \
    --query "value[].{principal:properties.principalId, email:properties.userEmailAddress, role:properties.roleDefinitionId, since:properties.createdOn}" -o table </dev/null
done
```

You see only the billing accounts you have a role on, so run it with the person who owns the contract. With an Enterprise Agreement, also check enrollment administrators, department administrators and account owners under **Cost Management + Billing**. Keep these roles to people in finance, with phishing-resistant MFA. Then compare the list of subscriptions with your [saved copy](#/prepare).
:::

:::step bastion | Check Azure Bastion | 10 min | A browser door to your machines, open from anywhere | disruptive
DART has seen attackers set up Bastion hosts of their own for command and control.[^dart] A shareable link is worse: whoever has it reaches the machine's sign-in page without an Azure account.[^bastion-link]

```azurecli risk=readonly title="Every Bastion host in the tenant, and what it allows"
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources
| where type =~ 'microsoft.network/bastionhosts'
| project name, resourceGroup, subscriptionId, links = tostring(properties.enableShareableLink), tunnels = tostring(properties.enableTunneling),
          files = tostring(properties.enableFileCopy), ipConnect = tostring(properties.enableIpConnect), id" --query "data" -o json | tee bastions.json |
  jq -r '.[] | [.name, .resourceGroup, "links=" + .links, "tunnels=" + .tunnels, "files=" + .files, "ip=" + .ipConnect] | @tsv'
```

```azurecli risk=disruptive title="Turn off shareable links and tunnels on every host"
jq -r '.[].id' bastions.json | while read -r ID; do
  az resource update --ids "$ID" --set properties.enableShareableLink=false properties.enableTunneling=false properties.enableIpConnect=false </dev/null >/dev/null \
    && echo "tightened $ID" || echo "FAILED $ID"
done
```

Delete a host that nobody can explain, after you've saved its settings and its session logs: `az resource delete --ids "<bastion-id>"`.
:::

:::step arc | Close the path from Azure to your own servers | An hour | Commands sent through Azure Arc to machines in your data center | disruptive
Anyone with the right role in Azure can run code on an Arc machine as SYSTEM or root.

```azurecli risk=readonly title="Every Arc machine, and every extension on it"
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources
| where type =~ 'microsoft.hybridcompute/machines'
| project name, status = tostring(properties.status), os = tostring(properties.osName), agent = tostring(properties.agentVersion), lastSeen = tostring(properties.lastStatusChange), id
| order by status asc" --query "data" -o table
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources
| where type =~ 'microsoft.hybridcompute/machines/extensions'
| project extension = name, publisher = tostring(properties.publisher), kind = tostring(properties.type), state = tostring(properties.provisioningState), id" --query "data" -o table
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
A factory has its own identity, stored connections, and agents inside your network. Skip this if you have none.

```azurecli risk=readonly title="Every factory, with its triggers and integration runtimes"
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q "
resources | where type =~ 'Microsoft.DataFactory/factories' | project id" --query "data[].id" -o tsv | tee factories.txt | while read -r F; do
  echo "== $F"
  az rest --method get --url "https://management.azure.com$F/triggers?api-version=2018-06-01" --query "value[].{trigger:name, state:properties.runtimeState}" -o table </dev/null
  az rest --method get --url "https://management.azure.com$F/integrationRuntimes?api-version=2018-06-01" --query "value[].{runtime:name, kind:properties.type}" -o table </dev/null
done
```

```azurecli risk=disruptive title="Stop every running trigger, and close the public side"
while read -r F; do
  az rest --method get --url "https://management.azure.com$F/triggers?api-version=2018-06-01" --query "value[?properties.runtimeState=='Started'].name" -o tsv </dev/null | while read -r T; do
    az rest --method post --url "https://management.azure.com$F/triggers/$T/stop?api-version=2018-06-01" </dev/null >/dev/null && echo "stopped $T" | tee -a stopped-triggers.txt || echo "FAILED $T"
  done
  az rest --method patch --url "https://management.azure.com$F?api-version=2018-06-01" --body '{"properties":{"publicNetworkAccess":"Disabled"}}' </dev/null >/dev/null && echo "closed $F" || echo "FAILED $F"
done < factories.txt
```

Then read the pipelines for a destination you don't own. Replace the keys of each self-hosted runtime with `regenerateAuthKey`,[^adf-rest] strip the factory's identity as in [scenario 1, step 2](#/s1/strip), and rotate every credential in its linked services.
:::

:::step intune | Check Intune | 30 min | Software and scripts pushed to every device you own | disruptive
Whoever controls Intune can run a script on every laptop, turn off antivirus or wipe the fleet. DART calls out changes that hit many devices at once.[^dart]

```powershell risk=readonly title="Who has an Intune role, and what changed"
Connect-MgGraph -TenantId '{{TENANT_ID}}' -Scopes 'DeviceManagementRBAC.Read.All', 'DeviceManagementApps.Read.All' -NoWelcome
$base = 'https://graph.microsoft.com/v1.0/deviceManagement/roleAssignments'
(Invoke-MgGraphRequest -Method GET -Uri $base -OutputType PSObject).value | Select-Object displayName, @{ n = 'members'; e = { $_.members -join ', ' } }, id | Format-Table -AutoSize

$since = '2026-12-01T00:00:00Z'
$next  = "https://graph.microsoft.com/v1.0/deviceManagement/auditEvents?`$filter=activityDateTime gt $since"
$rows  = while ($next) { $page = Invoke-MgGraphRequest -Method GET -Uri $next -OutputType PSObject; $page.value; $next = $page.'@odata.nextLink' }
$rows | Sort-Object activityDateTime | Select-Object activityDateTime, activityType, componentName, activityResult,
    @{ n = 'who'; e = { if ($_.actor.userPrincipalName) { $_.actor.userPrincipalName } else { $_.actor.applicationDisplayName } } }, @{ n = 'what'; e = { $_.resources.displayName -join ', ' } } |
    Export-Csv '.\intune-changes.csv' -NoTypeInformation
"$(@($rows).Count) changes saved"
```

`members` holds group IDs. The directory role **Intune Administrator** is on top of that, and [scenario 12, step 1](#/s12/roles) lists it.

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
Connect-ExchangeOnline -ShowBanner:$false
$out = foreach ($g in Get-RoleGroup -ResultSize Unlimited) { Get-RoleGroupMember -Identity $g.Name -ResultSize Unlimited | ForEach-Object { [pscustomobject]@{ Portal = 'Exchange'; Group = $g.Name; Member = $_.Name; Kind = $_.RecipientType } } }
Disconnect-ExchangeOnline -Confirm:$false

Connect-IPPSSession
$out += foreach ($g in Get-RoleGroup -ResultSize Unlimited) { Get-RoleGroupMember -Identity $g.Name -ResultSize Unlimited | ForEach-Object { [pscustomobject]@{ Portal = 'Purview'; Group = $g.Name; Member = $_.Name; Kind = $_.RecipientType } } }
Disconnect-ExchangeOnline -Confirm:$false
$out | Tee-Object -Variable roles | Format-Table -AutoSize
$roles | Export-Csv '.\mail-roles.csv' -NoTypeInformation
```

Pay attention to **eDiscovery Manager**, **Organization Management** and anything with impersonation or mailbox import and export. An eDiscovery Administrator can search every mailbox and site.[^edisc] Look for searches and exports that were created in the period, too.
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
Get-EXOMailbox -ResultSize Unlimited | Get-EXOMailboxPermission | Where-Object { $_.User -ne 'NT AUTHORITY\SELF' -and -not $_.IsInherited } | Export-Csv '.\mailbox-delegates.csv' -NoTypeInformation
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
```powershell risk=disruptive title="SharePoint and OneDrive: no Anyone links, and guests expire"
Connect-SPOService -Url 'https://<tenant>-admin.sharepoint.com'
Get-SPOTenant | Select-Object SharingCapability, OneDriveSharingCapability, ExternalUserExpirationRequired, ExternalUserExpireInDays | ConvertTo-Json | Out-File '.\spo-sharing-before.json'
Set-SPOTenant -SharingCapability ExternalUserSharingOnly -ExternalUserExpirationRequired $true -ExternalUserExpireInDays 30
```

Existing **Anyone** links stop working while this is set. To stop all outside sharing during the incident, use `Disabled`.[^spo-tenant] If either value was already stricter, leave it alone.

```powershell risk=disruptive title="Teams: only the organizations you name, and no private accounts"
Connect-MicrosoftTeams
Get-CsTenantFederationConfiguration | ConvertTo-Json -Depth 6 | Out-File '.\teams-federation-before.json'
$list = New-Object Collections.Generic.List[String]
'<partner-domain>' | ForEach-Object { $list.Add($_) }
Set-CsTenantFederationConfiguration -AllowFederatedUsers $true -AllowedDomainsAsAList $list -AllowTeamsConsumer $false -AllowTeamsConsumerInbound $false
```

The list replaces the one that was there.[^teams-fed] Fake help desk calls from an outside tenant are a common way in, so do this even if nothing points to Teams.
:::

## Prove it

- [ ] Every step above has a name, a time and a result next to it, including "we don't have this service".
- [ ] Nothing in the lists is unexplained. "Probably fine" counts as unexplained.
- [ ] The first script on this page, run again a day later, shows only your own changes.
- [ ] The [Azure and Entra undo watches](#/prove) stayed empty.
