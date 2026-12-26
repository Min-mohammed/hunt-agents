& {
$ErrorActionPreference = 'Stop'
if (Test-Path '.\vendor-app-grants-{{SP_ID}}.json') { 'Saved before. The first copy is kept.' } else {
    $roles  = Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId '{{SP_ID}}' -All -ErrorAction Stop
    $grants = Get-MgServicePrincipalOauth2PermissionGrant -ServicePrincipalId '{{SP_ID}}' -All -ErrorAction Stop
    @{ roles = @($roles); grants = @($grants) } | ConvertTo-Json -Depth 8 | Out-File '.\vendor-app-grants-{{SP_ID}}.json' -ErrorAction Stop
    "Saved $(@($roles).Count) app permissions and $(@($grants).Count) delegated permissions."
}
}
