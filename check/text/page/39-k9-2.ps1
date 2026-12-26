& {
foreach ($file in '.\xtap-default-before.json', '.\xtap-partners-before.json') { if (-not (Test-Path $file)) { throw "Stopped. $file is missing, so there is no way back yet. Run step 1 first." } }
$block = @{
    usersAndGroups = @{ accessType = 'blocked'; targets = @(@{ target = 'AllUsers'; targetType = 'user' }) }
    applications   = @{ accessType = 'blocked'; targets = @(@{ target = 'AllApplications'; targetType = 'application' }) }
}
$body = @{ b2bCollaborationInbound = $block; b2bCollaborationOutbound = $block; b2bDirectConnectInbound = $block; b2bDirectConnectOutbound = $block }

$failed = 0
try {
    Update-MgPolicyCrossTenantAccessPolicyDefault -BodyParameter $body -ErrorAction Stop
    "$(Get-Date -Format o) blocked by default"
} catch { $failed++; "$(Get-Date -Format o) FAILED the default: $($_.Exception.Message)" }
$partners = @()
try { $partners = @(Get-MgPolicyCrossTenantAccessPolicyPartner -All -ErrorAction Stop) }
catch { $failed++; "$(Get-Date -Format o) FAILED to read the partners, so none was changed: $($_.Exception.Message)" }
foreach ($partner in $partners) {
    try {
        Update-MgPolicyCrossTenantAccessPolicyPartner -CrossTenantAccessPolicyConfigurationPartnerTenantId $partner.TenantId -BodyParameter $body -ErrorAction Stop
        "$(Get-Date -Format o) blocked tenant $($partner.TenantId)"
    } catch { $failed++; "$(Get-Date -Format o) FAILED tenant $($partner.TenantId): $($_.Exception.Message)" }
}
if ($failed) { "FAILED: $failed calls were refused, so read the lines above" } else { "The default and $($partners.Count) partners are blocked" }
}
