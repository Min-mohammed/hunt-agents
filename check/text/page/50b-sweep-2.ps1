& {
$ErrorActionPreference = 'Stop'
Connect-ExchangeOnline -ShowBanner:$false -ErrorAction Stop
$out = @(foreach ($g in Get-RoleGroup -ResultSize Unlimited -ErrorAction Stop) { Get-RoleGroupMember -Identity $g.Name -ResultSize Unlimited -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Portal = 'Exchange'; Group = $g.Name; Member = $_.Name; Kind = $_.RecipientType } } })
Disconnect-ExchangeOnline -Confirm:$false

Connect-IPPSSession -ErrorAction Stop
$out += foreach ($g in Get-RoleGroup -ResultSize Unlimited -ErrorAction Stop) { Get-RoleGroupMember -Identity $g.Name -ResultSize Unlimited -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Portal = 'Purview'; Group = $g.Name; Member = $_.Name; Kind = $_.RecipientType } } }
$out += Get-eDiscoveryCaseAdmin -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Portal = 'Purview'; Group = 'eDiscovery Administrator'; Member = $_.Name; Kind = $_.RecipientType } }
Disconnect-ExchangeOnline -Confirm:$false
$out | Tee-Object -Variable roles | Format-Table -AutoSize
$roles | Export-Csv '.\mail-roles.csv' -NoTypeInformation
"$(@($roles).Count) members saved to mail-roles.csv"
}
