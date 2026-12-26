$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}'
Get-MgIdentityConditionalAccessPolicy -All | Where-Object { $_.DisplayName -like 'IR*' } | ForEach-Object {
    $p = $_
    $isForApps = [bool]$p.Conditions.ClientApplications.IncludeServicePrincipals
    [pscustomobject]@{
        Policy  = $p.DisplayName
        State   = $p.State
        Missing = if ($isForApps) { '-' } else { @($keep | Where-Object { $_ -notin $p.Conditions.Users.ExcludeUsers }) -join ', ' }
    }
} | Format-Table -AutoSize
