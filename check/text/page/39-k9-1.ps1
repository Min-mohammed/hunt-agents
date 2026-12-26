& {
$ErrorActionPreference = 'Stop'
$files = '.\xtap-default-before.json', '.\xtap-partners-before.json', '.\guests-before.csv', '.\invites-before.txt'
foreach ($file in $files) { if (Test-Path $file) { throw "$file exists already. It is your way back, so move it away before you make a new list." } }
$base = 'https://graph.microsoft.com/v1.0/policies/crossTenantAccessPolicy'
# Read everything first, so that nothing is saved if one call is refused
$default  = Invoke-MgGraphRequest -Method GET -Uri "$base/default" -OutputType Json
$partners = @()
$uri = "$base/partners"
while ($uri) {
    $page = Invoke-MgGraphRequest -Method GET -Uri $uri -OutputType Hashtable
    $partners += @($page.value)
    $uri = $page.'@odata.nextLink'
}
$invites = (Get-MgPolicyAuthorizationPolicy -ErrorAction Stop).AllowInvitesFrom
$columns = 'Id', 'UserPrincipalName', 'Mail', 'UserType', 'CreationType', 'AccountEnabled', 'CreatedDateTime'
$guests  = @(Get-MgUser -All -Property $columns -ErrorAction Stop |
    Where-Object { $_.UserType -eq 'Guest' -or $_.UserPrincipalName -like '*#EXT#*' -or $_.CreationType -eq 'Invitation' } | Select-Object $columns)

$default | Out-File '.\xtap-default-before.json'
@{ value = $partners } | ConvertTo-Json -Depth 20 | Out-File '.\xtap-partners-before.json'
$guests  | Export-Csv '.\guests-before.csv' -NoTypeInformation
$invites | Out-File '.\invites-before.txt'
"Saved the default, $($partners.Count) partners and $($guests.Count) external users. Invitations were allowed from: $invites"
}
