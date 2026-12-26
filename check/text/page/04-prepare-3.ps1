$out = New-Item -ItemType Directory -Force -Path ".\ir-state-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
$missed = [System.Collections.Generic.List[string]]::new()
function Save-State($Name, [scriptblock] $Read) {
    $got  = @(try { & $Read 2>&1 } catch { $_ })
    $bad  = @($got | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] })
    $rows = @($got | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] })
    $file = if ($bad) { "$Name.INCOMPLETE.json" } else { "$Name.json" }
    if ($rows -or -not $bad) {
        try { $ErrorActionPreference = 'Stop'; ConvertTo-Json -InputObject $rows -Depth 20 | Out-File -FilePath (Join-Path $out $file) -Encoding utf8 }
        catch { $bad = @($_); $rows = @() }
    }
    if ($bad) { $missed.Add($Name); "FAILED  $Name, $($rows.Count) rows saved: $($bad[0].Exception.Message)" } else { "saved   $Name, $($rows.Count) rows" }
}

Save-State 'ca-policies'          { Get-MgIdentityConditionalAccessPolicy -All }
Save-State 'ca-named-locations'   { Get-MgIdentityConditionalAccessNamedLocation -All }
Save-State 'authorization-policy' { Get-MgPolicyAuthorizationPolicy }
Save-State 'token-lifetimes'      { Get-MgPolicyTokenLifetimePolicy -All }
Save-State 'xtap-default'         { Get-MgPolicyCrossTenantAccessPolicyDefault }
Save-State 'xtap-partners'        { Get-MgPolicyCrossTenantAccessPolicyPartner -All }
Save-State 'domains'              { Get-MgDomain -All | Select-Object Id, AuthenticationType, IsDefault, IsInitial, IsVerified, IsRoot, IsAdminManaged, SupportedServices, PasswordValidityPeriodInDays, PasswordNotificationWindowInDays }
Save-State 'domain-federation'    { foreach ($d in Get-MgDomain -All | Where-Object AuthenticationType -eq 'Federated') { Get-MgDomainFederationConfiguration -DomainId $d.Id | Select-Object @{ n = 'DomainId'; e = { $d.Id } }, * } }
Save-State 'role-assignments'     { Get-MgRoleManagementDirectoryRoleAssignment -All }
Save-State 'role-eligibility'     { Get-MgRoleManagementDirectoryRoleEligibilitySchedule -All }
Save-State 'oauth-grants'         { Get-MgOauth2PermissionGrant -All }
Save-State 'applications'         { Get-MgApplication -All }
Save-State 'service-principals'   { Get-MgServicePrincipal -All }
Save-State 'users'                { Get-MgUser -All -Property Id, UserPrincipalName, AccountEnabled, UserType, OnPremisesSyncEnabled | Select-Object Id, UserPrincipalName, AccountEnabled, UserType, OnPremisesSyncEnabled }
# One call for each app, so these two take longest in a big tenant
Save-State 'federated-credentials' { foreach ($a in Get-MgApplication -All -Property Id, AppId) { Get-MgApplicationFederatedIdentityCredential -ApplicationId $a.Id -All | Select-Object @{ n = 'ApplicationId'; e = { $a.Id } }, @{ n = 'AppId'; e = { $a.AppId } }, Id, Name, Issuer, Subject, Audiences, Description } }
Save-State 'app-role-assignments'  { foreach ($s in Get-MgServicePrincipal -All -Property Id) { Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $s.Id -All } }

Get-ChildItem $out -Filter *.json | Get-FileHash -Algorithm SHA256 | Export-Csv -Path (Join-Path $out 'hashes.csv') -NoTypeInformation
if ($missed.Count) { "NOT COMPLETE. Failed: $($missed -join ', ')" } else { "Saved in $out" }
