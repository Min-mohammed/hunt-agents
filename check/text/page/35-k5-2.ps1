Get-MgIdentityConditionalAccessPolicy -Filter "startswith(displayName,'IR-05')" |
    ForEach-Object { Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $_.Id -State 'disabled' }
