---
id: services
path: /reference/services
title: Close one Azure service at a time
nav: Close one service at a time
group: Stop the attacker
desc: Pick a service. See how to close its network, change its keys and stop it, and what keeps working afterwards.
---

Use this page when a hunt gives you a resource instead of a scenario. Type a service name to filter. Every entry assumes you have already [removed the attacker's roles](#/s1/evict), because someone who can still write to the resource will undo these commands.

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
    az storage account keys renew --resource-group "{{RG}}" --account-name "{{SA}}" --key primary
    az storage account keys renew --resource-group "{{RG}}" --account-name "{{SA}}" --key secondary
    az storage account revoke-delegation-keys --resource-group "{{RG}}" --name "{{SA}}"
  left: SFTP local users keep their own passwords and SSH keys. List them with `az storage account local-user list`.
- n: Azure SQL Database
  icon: db
  cat: Data
  page: s14
  net: az sql server update --resource-group "{{RG}}" --name "<sql-server>" --enable-public-network false
  keys: |-
    az sql server ad-only-auth enable --resource-group "{{RG}}" --name "<sql-server>"
    az sql server update --resource-group "{{RG}}" --name "<sql-server>" --admin-password "<new-password>"
  left: Open sessions, and users created inside a database.
- n: SQL Managed Instance
  icon: db
  cat: Data
  net: az sql mi update --resource-group "{{RG}}" --name "<instance>" --public-data-endpoint-enabled false
  keys: |-
    az sql mi ad-only-auth enable --resource-group "{{RG}}" --name "<instance>"
    az sql mi update --resource-group "{{RG}}" --name "<instance>" --admin-password "<new-password>"
  left: Anyone inside its virtual network.
- n: Cosmos DB
  icon: db
  cat: Data
  page: s14
  net: az cosmosdb update --resource-group "{{RG}}" --name "<account>" --public-network-access DISABLED
  keys: |-
    for K in primary secondary primaryReadonly secondaryReadonly; do
      az cosmosdb keys regenerate --resource-group "{{RG}}" --name "<account>" --key-kind $K
    done
    az cosmosdb update --resource-group "{{RG}}" --name "<account>" --disable-local-auth true
  left: Built-in data roles, which are separate from Azure roles. List them with `az cosmosdb sql role assignment list`.
- n: PostgreSQL flexible server
  icon: db
  cat: Data
  page: s14
  net: az postgres flexible-server update --resource-group "{{RG}}" --name "<server>" --public-access Disabled
  keys: az postgres flexible-server update --resource-group "{{RG}}" --name "<server>" --admin-password "<new-password>"
  stop: az postgres flexible-server stop --resource-group "{{RG}}" --name "<server>"
  left: Other logins inside the server.
- n: MySQL flexible server
  icon: db
  cat: Data
  page: s19
  net: az mysql flexible-server update --resource-group "{{RG}}" --name "<server>" --public-access Disabled
  keys: az mysql flexible-server update --resource-group "{{RG}}" --name "<server>" --admin-password "<new-password>"
  stop: az mysql flexible-server stop --resource-group "{{RG}}" --name "<server>"
  left: Other logins inside the server.
- n: Azure Cache for Redis
  icon: db
  cat: Data
  net: az redis update --resource-group "{{RG}}" --name "<cache>" --set publicNetworkAccess=Disabled
  keys: |-
    az redis regenerate-keys --resource-group "{{RG}}" --name "<cache>" --key-type Primary
    az redis regenerate-keys --resource-group "{{RG}}" --name "<cache>" --key-type Secondary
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
  left: The managed identity token already taken, for about 24 hours. Deallocating also clears memory.
- n: Virtual machine scale set
  icon: vm
  cat: Compute
  stop: az vmss deallocate --resource-group "{{RG}}" --name "<scale-set>"
  keys: az vmss identity remove --resource-group "{{RG}}" --name "<scale-set>" --identities "{{UAMI_ID}}"
  left: The image and the extensions. New instances start with whatever is in them.
- n: App Service
  icon: app
  cat: Compute
  page: s4
  net: az webapp update --resource-group "{{RG}}" --name "{{WEBAPP}}" --set publicNetworkAccess=Disabled
  keys: az resource invoke-action --action newpassword --resource-group "{{RG}}" --name "{{WEBAPP}}" --resource-type Microsoft.Web/sites
  stop: az webapp stop --resource-group "{{RG}}" --name "{{WEBAPP}}"
  left: Deployment slots, which have their own passwords and their own network rules.
- n: Azure Functions
  icon: app
  cat: Compute
  net: az functionapp update --resource-group "{{RG}}" --name "<function-app>" --set publicNetworkAccess=Disabled
  keys: |-
    az functionapp keys list --resource-group "{{RG}}" --name "<function-app>"
    az functionapp keys set --resource-group "{{RG}}" --name "<function-app>" --key-type functionKeys --key-name default
  stop: az functionapp stop --resource-group "{{RG}}" --name "<function-app>"
  left: The master key and keys set on single functions. Renew those in the portal, under App keys and each function's Function keys.
- n: Azure Kubernetes Service
  icon: k8s
  cat: Compute
  page: s6
  net: az aks update --resource-group "{{RG}}" --name "{{AKS}}" --api-server-authorized-ip-ranges "{{IR_EGRESS}}"
  keys: |-
    az aks update --resource-group "{{RG}}" --name "{{AKS}}" --disable-local-accounts
    az aks rotate-certs --resource-group "{{RG}}" --name "{{AKS}}" --yes
  stop: az aks stop --resource-group "{{RG}}" --name "{{AKS}}"
  left: Service account tokens and secrets read from inside the cluster.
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
    az acr credential renew --name "<registry>" --password-name password
    az acr credential renew --name "<registry>" --password-name password2
    az acr update --name "<registry>" --admin-enabled false
    az acr token update --registry "<registry>" --name "<token>" --status disabled
  left: Images the attacker pushed. Compare digests with your build records. Closing the network needs the Premium tier.
- n: Automation account
  icon: gear
  cat: Automation
  keys: |-
    ID=$(az resource show --resource-group "{{RG}}" --name "<automation-account>" --resource-type Microsoft.Automation/automationAccounts --query id -o tsv)
    az rest --method patch --url "https://management.azure.com$ID?api-version=2023-11-01" --body '{"properties":{"disableLocalAuth":true}}'
  left: Schedules and runbooks. Disabling local authentication stops webhooks after a few minutes, and nothing else.
- n: Logic Apps (Consumption)
  icon: gear
  cat: Automation
  stop: |-
    ID=$(az resource show --resource-group "{{RG}}" --name "<logic-app>" --resource-type Microsoft.Logic/workflows --query id -o tsv)
    az rest --method post --url "https://management.azure.com$ID/disable?api-version=2016-06-01"
  left: Trigger addresses signed with the old key, if you turn it back on. Regenerate the access keys in the portal first. Connections hold their own credentials.
- n: Service Bus
  icon: gear
  cat: Messaging
  net: az servicebus namespace update --resource-group "{{RG}}" --name "<namespace>" --public-network-access Disabled --disable-local-auth true
  keys: |-
    for K in PrimaryKey SecondaryKey; do
      az servicebus namespace authorization-rule keys renew --resource-group "{{RG}}" --namespace-name "<namespace>" --name RootManageSharedAccessKey --key $K
    done
  left: Rules on single queues and topics. They have their own keys.
- n: Event Hubs
  icon: gear
  cat: Messaging
  net: az eventhubs namespace update --resource-group "{{RG}}" --name "<namespace>" --public-network-access Disabled --disable-local-auth true
  keys: |-
    for K in PrimaryKey SecondaryKey; do
      az eventhubs namespace authorization-rule keys renew --resource-group "{{RG}}" --namespace-name "<namespace>" --name RootManageSharedAccessKey --key $K
    done
  left: Rules on single event hubs. If your logs travel through it, closing it blinds you.
- n: Event Grid topic
  icon: gear
  cat: Messaging
  net: az eventgrid topic update --resource-group "{{RG}}" --name "<topic>" --public-network-access disabled
  keys: |-
    az eventgrid topic key regenerate --resource-group "{{RG}}" --name "<topic>" --key-name key1
    az eventgrid topic key regenerate --resource-group "{{RG}}" --name "<topic>" --key-name key2
  left: Subscriptions that send events to an address the attacker added.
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
  left: Subscription keys, one per caller. Regenerate them in the portal, under Subscriptions. Named values may hold secrets.
- n: Azure AI services and Azure OpenAI
  icon: brain
  cat: AI
  page: s13
  net: |-
    AI_ID=$(az cognitiveservices account show --resource-group "{{RG}}" --name "<ai-account>" --query id -o tsv)
    az resource patch --ids "$AI_ID" --properties '{"publicNetworkAccess":"Disabled"}'
  keys: |-
    az cognitiveservices account keys regenerate --resource-group "{{RG}}" --name "<ai-account>" --key-name Key1
    az cognitiveservices account keys regenerate --resource-group "{{RG}}" --name "<ai-account>" --key-name Key2
    AI_ID=$(az cognitiveservices account show --resource-group "{{RG}}" --name "<ai-account>" --query id -o tsv)
    az resource patch --ids "$AI_ID" --properties '{"disableLocalAuth":true}'
  left: Old keys, for minutes and sometimes hours after you turn key access off. Deployments the attacker created, which keep costing money.
- n: Azure AI Search
  icon: brain
  cat: AI
  page: s13
  net: az search service update --resource-group "{{RG}}" --name "<search-service>" --public-access disabled
  keys: |-
    az search admin-key renew --resource-group "{{RG}}" --service-name "<search-service>" --key-kind primary
    az search admin-key renew --resource-group "{{RG}}" --service-name "<search-service>" --key-kind secondary
  left: Query keys. Delete and create those one by one.
- n: Batch
  icon: gear
  cat: Compute
  net: az batch account set --resource-group "{{RG}}" --name "<account>" --public-network-access Disabled
  keys: |-
    az batch account keys renew --resource-group "{{RG}}" --name "<account>" --key-name primary
    az batch account keys renew --resource-group "{{RG}}" --name "<account>" --key-name secondary
  left: Pools that are already running. Look for ones you didn't create.
- n: IoT Hub
  icon: gear
  cat: Integration
  net: az iot hub update --resource-group "{{RG}}" --name "<hub>" --set properties.publicNetworkAccess=Disabled
  keys: |-
    az iot hub policy renew-key --resource-group "{{RG}}" --hub-name "<hub>" --name iothubowner --renew-key primary
    az iot hub policy renew-key --resource-group "{{RG}}" --hub-name "<hub>" --name iothubowner --renew-key secondary
  left: Keys that belong to single devices.
```

## A service that isn't listed

Most Azure services follow the same pattern. Check three things in this order:

1. **Is there a public side?** Look for `publicNetworkAccess` in the resource's JSON. Many services accept the generic form:

```azurecli risk=disruptive title="Generic: turn off public access and local keys, if the service supports both"
az resource show --ids "<resource-id>" --query "properties.{public:publicNetworkAccess, noKeys:disableLocalAuth}"
az resource patch --ids "<resource-id>" --properties '{"publicNetworkAccess":"Disabled","disableLocalAuth":true}'
az resource show --ids "<resource-id>" --query "properties.{public:publicNetworkAccess, noKeys:disableLocalAuth}"
```

2. **Does it have keys of its own?** Look in the Activity Log for actions such as `listKeys`, `listSecrets` or `listCredentials` on that resource. If anyone called one during the window, regenerate the keys.
3. **Does it have an identity?** Then it can reach other services. Strip that identity with [scenario 1, step 2](#/s1/strip).

> [!NOTE]
> Not checked here: Azure Databricks, Azure Machine Learning, Synapse and Data Factory. Their full command sets need extra CLI extensions that weren't available when these commands were checked.
