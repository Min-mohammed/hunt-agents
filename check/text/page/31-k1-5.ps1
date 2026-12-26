Get-MgIdentityConditionalAccessPolicy -Filter "startswith(displayName,'IR-01')" |
    ForEach-Object { Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $_.Id -State 'disabled' }
