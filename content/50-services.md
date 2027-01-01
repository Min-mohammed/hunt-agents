---
id: services
path: /reference/services
title: Contain one Azure service at a time
nav: Contain one Azure service
also: Close one service at a time
group: Stop the attacker
desc: Pick a service. See how to close its network, change its keys and stop it, and what keeps working afterwards.
---

Use this page when you know which service they're in, but not how they got there. Type its name to find it. [Take the attacker's roles away](#/s1/evict) first, because someone who can still change the service will undo these commands. The commands that change keys don't show the new ones, so they don't end up in a terminal log. The owner of an application can read its new key when it's needed.

:::services
:::

```services
- n: Key Vault
  icon: vault
  cat: Data
  page: s1
  net: az keyvault update --resource-group "{{RG}}" --name "{{KV}}" --public-network-access Disabled --default-action Deny --bypass None
  keys: az keyvault secret set-attributes --vault-name "{{KV}}" --name "<secret-name>" --version "<version>" --enabled false
  left: Values already read. Template deployments and private endpoints still reach the vault.
- n: Storage account
  icon: db
  cat: Data
  page: s7
  net: az storage account update --resource-group "{{RG}}" --name "{{SA}}" --public-network-access Disabled --default-action Deny --bypass None
  keys: |-
    az storage account update --resource-group "{{RG}}" --name "{{SA}}" --allow-shared-key-access false
    az storage account keys renew --resource-group "{{RG}}" --account-name "{{SA}}" --key key1 -o none
    az storage account keys renew --resource-group "{{RG}}" --account-name "{{SA}}" --key key2 -o none
    az storage account revoke-delegation-keys --resource-group "{{RG}}" --name "{{SA}}"
  left: Rules for single Azure resources[^st-net-limits] and private endpoints[^st-net] can still reach the account. [Scenario 7, step 2](#/s7/network) lists and removes them. SFTP local users keep their own passwords and SSH keys. List them with `az storage account local-user list`.
- n: Azure SQL Database
  icon: db
  cat: Data
  page: s14
  net: az sql server update --resource-group "{{RG}}" --name "<sql-server>" --enable-public-network false
  keys: |-
    {
      printf 'New admin password: '; IFS= read -rs NEWPW; echo
      if [ -n "$NEWPW" ]; then
        az sql server update --resource-group "{{RG}}" --name "<sql-server>" --admin-password "$NEWPW"
      else echo "STOPPED: no password given, so the password was not changed"; fi
      unset NEWPW
      az sql server ad-only-auth enable --resource-group "{{RG}}" --name "<sql-server>"
    }
  left: Open sessions, and users created inside a database. With public access off, Azure refuses to add, change or remove firewall rules.[^sql-net] Delete the attacker's rules first, or as soon as you open the server again. The last key command fails if the server has no Microsoft Entra admin, and then every other SQL login keeps working.[^sql-entra-only] Look with `az sql server ad-admin list`, and set one with `az sql server ad-admin create`. The SQL Server Contributor role can't turn this setting on.[^sql-entra-only]
- n: SQL Managed Instance
  icon: db
  cat: Data
  net: az sql mi update --resource-group "{{RG}}" --name "<instance>" --public-data-endpoint-enabled false
  keys: |-
    {
      printf 'New admin password: '; IFS= read -rs NEWPW; echo
      if [ -n "$NEWPW" ]; then
        az sql mi update --resource-group "{{RG}}" --name "<instance>" --admin-password "$NEWPW"
      else echo "STOPPED: no password given, so the password was not changed"; fi
      unset NEWPW
      az sql mi ad-only-auth enable --resource-group "{{RG}}" --name "<instance>"
    }
  left: Anyone inside its virtual network. The last key command fails if the instance has no Microsoft Entra admin, and then every other SQL login keeps working.[^sql-entra-only] Look with `az sql mi ad-admin list`, and set one with `az sql mi ad-admin create`. The SQL Managed Instance Contributor role can't turn this setting on.[^sql-entra-only]
- n: Cosmos DB
  icon: db
  cat: Data
  page: s14
  net: az cosmosdb update --resource-group "{{RG}}" --name "<account>" --public-network-access DISABLED
  keys: |-
    for K in primary secondary primaryReadonly secondaryReadonly; do
      az cosmosdb keys regenerate --resource-group "{{RG}}" --name "<account>" --key-kind $K -o none
    done
    az cosmosdb update --resource-group "{{RG}}" --name "<account>" --disable-local-auth true
  left: Built-in data roles, which are separate from Azure roles. List them with `az cosmosdb sql role assignment list`.
- n: PostgreSQL flexible server
  icon: db
  cat: Data
  page: s14
  net: az postgres flexible-server update --resource-group "{{RG}}" --name "<server>" --public-access Disabled
  keys: |-
    {
      printf 'New admin password: '; IFS= read -rs NEWPW; echo
      if [ -n "$NEWPW" ]; then
        az postgres flexible-server update --resource-group "{{RG}}" --name "<server>" --admin-password "$NEWPW"
      else echo "STOPPED: no password given, so the password was not changed"; fi
      unset NEWPW
    }
  stop: az postgres flexible-server stop --resource-group "{{RG}}" --name "<server>"
  left: Other logins inside the server. A stopped server starts again by itself after 7 days.[^pg-limits] A server that was deployed in a virtual network has no public access to turn off.[^pg-limits] Close it with the rules of that network.
- n: MySQL flexible server
  icon: db
  cat: Data
  page: s19
  net: az mysql flexible-server update --resource-group "{{RG}}" --name "<server>" --public-access Disabled
  keys: |-
    {
      printf 'New admin password: '; IFS= read -rs NEWPW; echo
      if [ -n "$NEWPW" ]; then
        az mysql flexible-server update --resource-group "{{RG}}" --name "<server>" --admin-password "$NEWPW"
      else echo "STOPPED: no password given, so the password was not changed"; fi
      unset NEWPW
    }
  stop: az mysql flexible-server stop --resource-group "{{RG}}" --name "<server>"
  left: Other logins inside the server. A stopped server starts again by itself after 30 days, and a server with read replicas can't be stopped.[^mysql-stop] A server that was deployed in a virtual network can't switch between public and private access.[^mysql-net] Close it with the rules of that network.
- n: Azure Cache for Redis
  icon: db
  cat: Data
  net: az redis update --resource-group "{{RG}}" --name "<cache>" --set publicNetworkAccess=Disabled
  keys: |-
    az redis regenerate-keys --resource-group "{{RG}}" --name "<cache>" --key-type Primary -o none
    az redis regenerate-keys --resource-group "{{RG}}" --name "<cache>" --key-type Secondary -o none
  left: Anything a tunnel or web shell stored in the cache. In one case a tunnel kept its state there.
- n: Managed disks and snapshots
  icon: file
  cat: Data
  net: az disk update --resource-group "{{RG}}" --name "<disk>" --network-access-policy DenyAll --public-network-access Disabled
  keys: |-
    az disk revoke-access --resource-group "{{RG}}" --name "<disk>"
    az snapshot revoke-access --resource-group "{{RG}}" --name "<snapshot>"
  left: Copies already downloaded. A disk export is a full copy of the machine, including its password hashes.
- n: Virtual machine
  icon: vm
  cat: Compute
  page: s18
  stop: az vm deallocate --resource-group "{{RG}}" --name "{{VM}}"
  net: az network nic update --ids "<nic-id>" --network-security-group ir-isolate
  keys: az vm identity remove --resource-group "{{RG}}" --name "{{VM}}" --identities "{{UAMI_ID}}"
  left: The managed identity token already taken, for about 24 hours. Deallocating also clears memory. Connections that are already open survive the network change.[^nsg] The group `ir-isolate` has to exist first. [Scenario 18, step 1](#/s18/isolate) creates it.
- n: Virtual machine scale set
  icon: vm
  cat: Compute
  stop: az vmss deallocate --resource-group "{{RG}}" --name "<scale-set>"
  keys: az vmss identity remove --resource-group "{{RG}}" --name "<scale-set>" --identities "{{UAMI_ID}}"
  left: The image and the extensions. New instances start with whatever is in them. If the scale set uses the manual upgrade policy, running instances don't pick up a change by themselves.[^vmss-upgrade] `az vmss update-instances` makes them follow, but it gives them everything else in the scale set's settings too,[^vmss-manual] and some changes need a restart.[^vmss-upgrade] If the attacker changed the image or added an extension, it spreads that to every machine you name. So save the evidence, check the settings with `az vmss show` and `az vmss extension list`, and only then run it. Microsoft's page doesn't say how this works for identities, so check that a running instance can't get a new token. [Taking the identity's roles away](#/s1/strip) doesn't depend on any of this. The managed identity token already taken works for about 24 hours.
- n: App Service
  icon: app
  cat: Compute
  page: s4
  net: az webapp update --resource-group "{{RG}}" --name "{{WEBAPP}}" --set publicNetworkAccess=Disabled
  keys: az resource invoke-action --action newpassword --resource-group "{{RG}}" --name "{{WEBAPP}}" --resource-type Microsoft.Web/sites
  stop: az webapp stop --resource-group "{{RG}}" --name "{{WEBAPP}}"
  left: Kudu, the site for deployments and commands. It can keep running when you stop the app,[^app-settings] so a copied password may still open it until you reset it. [K7, step 3](#/k7/compute) shows a setting that should stop it too. Deployment slots have their own passwords and their own network rules.
- n: Azure Functions
  icon: app
  cat: Compute
  net: az functionapp update --resource-group "{{RG}}" --name "<function-app>" --set publicNetworkAccess=Disabled
  keys: |-
    {
      BAD=0
      for T in functionKeys systemKeys; do
        L=$(az functionapp keys list --resource-group "{{RG}}" --name "<function-app>" --query "keys($T)" -o tsv </dev/null) || { echo "FAILED: could not read the $T, so none of them is renewed"; BAD=$((BAD+1)); continue; }
        while read -r K; do
          [ -n "$K" ] || continue
          az functionapp keys set --resource-group "{{RG}}" --name "<function-app>" --key-type "$T" --key-name "$K" -o none </dev/null && echo "renewed $T $K" || { echo "FAILED $T $K"; BAD=$((BAD+1)); }
        done <<<"$L"
      done
      az resource invoke-action --action newpassword --resource-group "{{RG}}" --name "<function-app>" --resource-type Microsoft.Web/sites </dev/null || { echo "FAILED: the deployment password is not reset"; BAD=$((BAD+1)); }
      [ "$BAD" = 0 ] && echo "finished, nothing failed" || echo "FAILED steps: $BAD, see above"
    }
  stop: az functionapp stop --resource-group "{{RG}}" --name "<function-app>"
  left: The master key and keys set on single functions. Renew those in the portal, under App keys and each function's Function keys. Event Grid calls the app with a system key, so its subscriptions need the new one.[^fn-keys] Kudu can keep running when you stop the app,[^app-settings] so a copied deployment password may still open it until you reset it.
- n: Azure Kubernetes Service
  icon: k8s
  cat: Compute
  page: s6
  net: |-
    # Save the old list. The file also shows how the nodes reach the internet, with the IDs of the public addresses that Azure manages for them
    [ -s "aks-{{AKS}}-before.json" ] || az aks show --resource-group "{{RG}}" --name "{{AKS}}" --query "{network:networkProfile, api:apiServerAccessProfile}" -o json > "aks-{{AKS}}-before.json"
    cat "aks-{{AKS}}-before.json"
    # Print the address behind each of those IDs
    az aks show --resource-group "{{RG}}" --name "{{AKS}}" --query "networkProfile.[loadBalancerProfile.effectiveOutboundIPs, natGatewayProfile.effectiveOutboundIPs][].id" -o tsv </dev/null | while read -r ID; do az network public-ip show --ids "$ID" --query ipAddress -o tsv </dev/null || echo "FAILED $ID"; done
    # Name every address that came back, separated by commas, and any address in the old list that you know and that must keep working
    az aks update --resource-group "{{RG}}" --name "{{AKS}}" --api-server-authorized-ip-ranges "{{IR_EGRESS}},<cluster-egress-ips>"
  keys: |-
    az aks update --resource-group "{{RG}}" --name "{{AKS}}" --disable-local-accounts
    az aks rotate-certs --resource-group "{{RG}}" --name "{{AKS}}" --yes
  stop: az aks stop --resource-group "{{RG}}" --name "{{AKS}}"
  left: Service account tokens and secrets read from inside the cluster. The address list replaces the old one. A cluster can have several outbound addresses (from its load balancer, NAT gateway or firewall). Leave one out, and its nodes can lose the API server.[^aks-ranges][^aks-conn] If no address comes back, [scenario 6, step 1](#/s6/api) says where to look. The change can take two minutes, and a private cluster can't use the list.[^aks-ranges]
- n: Container Apps
  icon: box
  cat: Compute
  net: az containerapp ingress disable --resource-group "{{RG}}" --name "<container-app>"
  stop: |-
    ID=$(az containerapp show --resource-group "{{RG}}" --name "<container-app>" --query id -o tsv)
    az rest --method post --url "https://management.azure.com$ID/stop?api-version=2025-07-01"
  left: Its managed identity token, and secrets stored in the app.
- n: Container Instances
  icon: box
  cat: Compute
  stop: az container stop --resource-group "{{RG}}" --name "<container-group>"
  left: Environment variables, which often hold secrets, stay readable to anyone with a role on the resource.
- n: Container Registry
  icon: box
  cat: Compute
  page: s16
  net: az acr update --name "<registry>" --public-network-enabled false
  keys: |-
    az acr credential renew --name "<registry>" --password-name password -o none
    az acr credential renew --name "<registry>" --password-name password2 -o none
    az acr update --name "<registry>" --admin-enabled false
    az acr token update --registry "<registry>" --name "<token>" --status disabled
  left: Images the attacker pushed. Compare digests with your build records. Closing the network needs the Premium tier.
- n: Automation account
  icon: gear
  cat: Automation
  keys: |-
    ID=$(az resource show --resource-group "{{RG}}" --name "<automation-account>" --resource-type Microsoft.Automation/automationAccounts --query id -o tsv)
    az rest --method patch --url "https://management.azure.com$ID?api-version=2023-11-01" --body '{"properties":{"disableLocalAuth":true}}'
  left: Schedules and runbooks. Disabling local authentication stops webhooks after a few minutes. It also stops source control sync, State Configuration and agent-based hybrid workers.[^auto-local]
- n: Logic Apps (Consumption)
  icon: gear
  cat: Automation
  stop: |-
    ID=$(az resource show --resource-group "{{RG}}" --name "<logic-app>" --resource-type Microsoft.Logic/workflows --query id -o tsv)
    az rest --method post --url "https://management.azure.com$ID/disable?api-version=2016-06-01"
  left: Runs that have already started. They keep going until they finish.[^logic] Cancel them in the portal, under Runs history.[^logic-cancel] When you turn the app back on, its trigger fires for everything it missed, unless you edit and save the trigger first.[^logic] Trigger addresses signed with the old key also work again. Regenerate the access keys in the portal first. Connections hold their own credentials.
- n: Service Bus
  icon: gear
  cat: Messaging
  net: |-
    az servicebus namespace update --resource-group "{{RG}}" --name "<namespace>" --disable-local-auth true
    az servicebus namespace update --resource-group "{{RG}}" --name "<namespace>" --public-network-access Disabled
  keys: |-
    for K in PrimaryKey SecondaryKey; do
      az servicebus namespace authorization-rule keys renew --resource-group "{{RG}}" --namespace-name "<namespace>" --name RootManageSharedAccessKey --key $K -o none
    done
  left: Other rules on the namespace, and rules on single queues and topics. They have their own keys. List the first kind with `az servicebus namespace authorization-rule list`. With public access off, only private endpoints get in, and those need the Premium tier.[^sb-private] It isn't confirmed that a lower tier accepts the second network command, so read its answer. If it's refused, allow only your own addresses with the namespace's IP firewall rules, which the Standard tier has too.[^sb-ip] Set their default action to Deny, or they block nothing.
- n: Event Hubs
  icon: gear
  cat: Messaging
  net: |-
    az eventhubs namespace update --resource-group "{{RG}}" --name "<namespace>" --disable-local-auth true
    az eventhubs namespace update --resource-group "{{RG}}" --name "<namespace>" --public-network-access Disabled
  keys: |-
    for K in PrimaryKey SecondaryKey; do
      az eventhubs namespace authorization-rule keys renew --resource-group "{{RG}}" --namespace-name "<namespace>" --name RootManageSharedAccessKey --key $K -o none
    done
  left: Other rules on the namespace, and rules on single event hubs. They have their own keys. List the first kind with `az eventhubs namespace authorization-rule list`. With public access off, only private endpoints get in,[^eh-ip] and the Basic tier has none.[^eh-private] If your logs travel through it, closing it blinds you.
- n: Event Grid topic
  icon: gear
  cat: Messaging
  net: az eventgrid topic update --resource-group "{{RG}}" --name "<topic>" --public-network-access disabled
  keys: |-
    az eventgrid topic key regenerate --resource-group "{{RG}}" --name "<topic>" --key-name key1 -o none
    az eventgrid topic key regenerate --resource-group "{{RG}}" --name "<topic>" --key-name key2 -o none
  left: Subscriptions that send events to an address the attacker added.
- n: Data Factory
  icon: gear
  cat: Integration
  page: s22
  net: |-
    ADF_ID=$(az resource show --resource-group "{{RG}}" --name "<factory>" --resource-type Microsoft.DataFactory/factories --query id -o tsv)
    [ -n "$ADF_ID" ] && az rest --method patch --url "https://management.azure.com$ADF_ID?api-version=2018-06-01" --body '{"properties":{"publicNetworkAccess":"Disabled"}}' --query "properties.publicNetworkAccess" -o tsv
  keys: |-
    ADF_ID=$(az resource show --resource-group "{{RG}}" --name "<factory>" --resource-type Microsoft.DataFactory/factories --query id -o tsv)
    for K in authKey1 authKey2; do
      [ -n "$ADF_ID" ] && az rest --method post --url "https://management.azure.com$ADF_ID/integrationRuntimes/<runtime>/regenerateAuthKey?api-version=2018-06-01" --body "{\"keyName\":\"$K\"}" >/dev/null && echo "renewed $K" || echo "FAILED $K"
    done
  left: Almost everything, until you also stop it. The first command covers self-hosted runtimes only, and pipelines on Azure's own runtime can still send data out.[^adf-link] [Scenario 22, step 3](#/s22/stop) stops the triggers and the runs. The factory's identity and its stored connections keep their rights until you take them away.
- n: App Configuration
  icon: file
  cat: Integration
  net: az appconfig update --resource-group "{{RG}}" --name "<store>" --public-network-access Disabled
  keys: az appconfig update --resource-group "{{RG}}" --name "<store>" --disable-local-auth true
  left: Values already read, and older values kept in revision history. Turning local authentication off deletes the access keys. Turning it back on makes new ones.
- n: API Management
  icon: web
  cat: Integration
  net: az apim update --resource-group "{{RG}}" --name "<service>" --public-network-access false
  left: The public side, if the instance has no private endpoint. The command works only after one is set up, and only on the classic tiers. Standard v2 uses the portal and Premium v2 the REST API.[^apim-private] Without a private endpoint, suspend the subscriptions the attacker used.[^apim-subs] Subscription keys also stay, one per caller. Regenerate them in the portal, under Subscriptions. Named values may hold secrets.
- n: Azure AI services and Azure OpenAI
  icon: brain
  cat: AI
  page: s13
  net: |-
    AI_ID=$(az cognitiveservices account show --resource-group "{{RG}}" --name "<ai-account>" --query id -o tsv)
    az resource patch --ids "$AI_ID" --properties '{"publicNetworkAccess":"Disabled"}'
  keys: |-
    az cognitiveservices account keys regenerate --resource-group "{{RG}}" --name "<ai-account>" --key-name Key1 -o none
    az cognitiveservices account keys regenerate --resource-group "{{RG}}" --name "<ai-account>" --key-name Key2 -o none
    AI_ID=$(az cognitiveservices account show --resource-group "{{RG}}" --name "<ai-account>" --query id -o tsv)
    az resource patch --ids "$AI_ID" --properties '{"disableLocalAuth":true}'
  left: Old keys, for minutes and sometimes hours after you turn key access off. Deployments the attacker created, which keep costing money.
- n: Azure AI Search
  icon: brain
  cat: AI
  page: s13
  net: az search service update --resource-group "{{RG}}" --name "<search-service>" --public-access disabled
  keys: |-
    az search admin-key renew --resource-group "{{RG}}" --service-name "<search-service>" --key-kind primary -o none
    az search admin-key renew --resource-group "{{RG}}" --service-name "<search-service>" --key-kind secondary -o none
  left: Query keys. Delete and create those one by one.
- n: Batch
  icon: gear
  cat: Compute
  net: az batch account set --resource-group "{{RG}}" --name "<account>" --public-network-access Disabled
  keys: |-
    az batch account keys renew --resource-group "{{RG}}" --name "<account>" --key-name primary -o none
    az batch account keys renew --resource-group "{{RG}}" --name "<account>" --key-name secondary -o none
  left: Pools that are already running. Look for ones you didn't create.
- n: IoT Hub
  icon: gear
  cat: Integration
  net: az iot hub update --resource-group "{{RG}}" --name "<hub>" --set properties.publicNetworkAccess=Disabled
  keys: |-
    {
      BAD=0
      L=$(az iot hub policy list --resource-group "{{RG}}" --hub-name "<hub>" --query "[].keyName" -o tsv </dev/null) || { echo "FAILED: could not read the policies, so nothing is renewed"; BAD=1; L=; }
      while read -r P; do
        [ -n "$P" ] || continue
        for K in primary secondary; do
          az iot hub policy renew-key --resource-group "{{RG}}" --hub-name "<hub>" --name "$P" --renew-key $K -o none </dev/null && echo "renewed $P $K" || { echo "FAILED $P $K"; BAD=$((BAD+1)); }
        done
      done <<<"$L"
      [ "$BAD" = 0 ] && echo "finished, nothing failed" || echo "FAILED steps: $BAD, see above"
    }
  left: Keys that belong to single devices. A new hub has five shared policies, and an attacker can add more.[^iot-sas][^iot-write] The commands renew them all. Delete a policy that nobody recognizes with `az iot hub policy delete`.
```

## A service that isn't listed

Most Azure services follow the same pattern. Check three things in this order:

1. **Is there a public side?** Look for `publicNetworkAccess` in the resource's JSON. Many services accept the generic form:

```azurecli risk=disruptive title="Generic: turn off public access and local keys, if the service supports both"
az resource show --ids "<resource-id>" --query "{id:id, public:properties.publicNetworkAccess, noKeys:properties.disableLocalAuth}" -o json | tee -a settings-before.json
az resource patch --ids "<resource-id>" --properties '{"publicNetworkAccess":"Disabled","disableLocalAuth":true}'
az resource show --ids "<resource-id>" --query "properties.{public:publicNetworkAccess, noKeys:disableLocalAuth}"
```

   The first line adds the old values to `settings-before.json`. That is your way back.

2. **Does it have keys of its own?** Look in the Activity Log for actions such as `listKeys`, `listSecrets` or `listCredentials` on that resource. If anyone called one during the window, regenerate the keys.
3. **Does it have an identity?** Then it can reach other services. Strip that identity with [scenario 1, step 2](#/s1/strip).

> [!NOTE]
> Not checked here: Azure Databricks, Azure Machine Learning and Synapse. Their full command sets need extra CLI extensions that weren't available when these commands were checked.
