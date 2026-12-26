& {
$ErrorActionPreference = 'Stop'
$fed = Get-MgDomainFederationConfiguration -DomainId '<domain>' -ErrorAction Stop
$new = Get-AdfsCertificate -CertificateType Token-Signing -ErrorAction Stop
if (-not $fed -or @($new).Count -ne 2) { throw 'Stopped. There must be one federation setting and two token-signing certificates. Entra ID was not changed.' }
$b64 = { param($c) [Convert]::ToBase64String($c.Certificate.GetRawCertData()) }
Update-MgDomainFederationConfiguration -DomainId '<domain>' -InternalDomainFederationId $fed.Id -ErrorAction Stop `
    -SigningCertificate     (& $b64 ($new | Where-Object IsPrimary)) `
    -NextSigningCertificate (& $b64 ($new | Where-Object { -not $_.IsPrimary }))
}
