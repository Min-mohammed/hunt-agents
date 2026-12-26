& {
$ErrorActionPreference = 'Stop'
$keep = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}'
$all  = @(Get-MgIdentityConditionalAccessPolicy -All -ErrorAction Stop)
$all |
    Where-Object { $_.State -eq 'enabled' -and $_.GrantControls.BuiltInControls -contains 'block' } |
    ForEach-Object {
        $policy  = $_
        $missing = $keep | Where-Object { $_ -notin $policy.Conditions.Users.ExcludeUsers }
        if ($missing) { [pscustomobject]@{ Policy = $policy.DisplayName; NotExcluded = $missing -join ', ' } }
    }
"$($all.Count) policies read"
}
