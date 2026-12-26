Get-MgDomain -All | Format-Table Id, AuthenticationType, IsVerified, IsDefault
Get-MgDomain -All | Where-Object AuthenticationType -eq 'Federated' | ForEach-Object {
    "Domain: $($_.Id)"
    Get-MgDomainFederationConfiguration -DomainId $_.Id | Format-List DisplayName, IssuerUri, PassiveSignInUri, FederatedIdpMfaBehavior, SigningCertificate, NextSigningCertificate
}
