// The inbox for feedback: one function that can only be written to, and one table that only you can read.
// There is no password or key in it, except the one that sends you mail, if you want mail. scripts/inbox.sh puts this into Azure.
@description('The web addresses that may send feedback here')
param origins array
@description('The object ID of the person who reads the feedback')
param reader string
@description('The key of resend.com that sends new feedback by mail, and the address that gets it. Empty means no mail')
@secure()
param mailKey string = ''
param mailTo string = ''
param location string = resourceGroup().location
param name string = 'hunt-inbox-${uniqueString(resourceGroup().id)}'

var app = 'app'
var roles = {
  blobOwner: 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b' // Storage Blob Data Owner: the function's own program files
  tableWriter: '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3' // Storage Table Data Contributor
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'huntinbox${uniqueString(resourceGroup().id)}'
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    allowSharedKeyAccess: false
    allowBlobPublicAccess: false
    defaultToOAuthAuthentication: true
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
  resource blobs 'blobServices' = {
    name: 'default'
    resource files 'containers' = { name: app }
  }
  resource tables 'tableServices' = {
    name: 'default'
    resource feedback 'tables' = { name: 'feedback' }
  }
}

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: name
  location: location
  kind: 'functionapp'
  sku: { name: 'FC1', tier: 'FlexConsumption' }
  properties: { reserved: true }
}

resource site 'Microsoft.Web/sites@2024-04-01' = {
  name: name
  location: location
  kind: 'functionapp,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${storage.properties.primaryEndpoints.blob}${app}'
          authentication: { type: 'SystemAssignedIdentity' }
        }
      }
      // one small copy at most, so that a flood of messages can't turn into a bill
      scaleAndConcurrency: { maximumInstanceCount: 1, instanceMemoryMB: 512 }
      runtime: { name: 'node', version: '24' }
    }
    siteConfig: {
      minTlsVersion: '1.2'
      cors: { allowedOrigins: origins }
      appSettings: [
        { name: 'AzureWebJobsStorage__accountName', value: storage.name }
        { name: 'TABLE_URL', value: 'https://${storage.name}.table.${environment().suffixes.storage}' }
        { name: 'MAIL_KEY', value: mailKey }
        { name: 'MAIL_TO', value: mailTo }
        { name: 'ALLOWED_ORIGINS', value: join(origins, ',') }
      ]
    }
  }
  resource noFtp 'basicPublishingCredentialsPolicies' = {
    name: 'ftp'
    properties: { allow: false }
  }
  resource noPassword 'basicPublishingCredentialsPolicies' = {
    name: 'scm'
    properties: { allow: false }
  }
}

resource ownFiles 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, name, roles.blobOwner)
  scope: storage
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.blobOwner)
    principalId: site.identity.principalId
    principalType: 'ServicePrincipal'
  }
}
resource writes 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage::tables::feedback.id, name, roles.tableWriter)
  scope: storage::tables::feedback
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.tableWriter)
    principalId: site.identity.principalId
    principalType: 'ServicePrincipal'
  }
}
resource reads 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage::tables::feedback.id, reader, roles.tableWriter)
  scope: storage::tables::feedback
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.tableWriter)
    principalId: reader
    principalType: 'User'
  }
}

output app string = site.name
output account string = storage.name
output address string = 'https://${site.properties.defaultHostName}/api/feedback'
