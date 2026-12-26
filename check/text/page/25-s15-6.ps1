Update-AdfsCertificate -CertificateType Token-Signing -Urgent
Update-AdfsCertificate -CertificateType Token-Signing
Get-AdfsCertificate -CertificateType Token-Signing | Select-Object IsPrimary, Thumbprint, StoreName
