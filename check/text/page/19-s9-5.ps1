Remove-MgApplicationPassword      -ApplicationId '<app-object-id>' -KeyId '<key-id>'
Remove-MgServicePrincipalPassword -ServicePrincipalId '{{SP_ID}}'  -KeyId '<key-id>'
Remove-MgApplicationFederatedIdentityCredential -ApplicationId '<app-object-id>' -FederatedIdentityCredentialId '<credential-id>'
