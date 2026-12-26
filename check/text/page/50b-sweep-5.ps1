& {
$ErrorActionPreference = 'Stop'
Connect-MicrosoftTeams
$now = Get-CsTenantFederationConfiguration -ErrorAction Stop
if (-not (Test-Path '.\teams-federation-before.json')) { $now | ConvertTo-Json -Depth 6 | Out-File '.\teams-federation-before.json' -ErrorAction Stop }
else { 'teams-federation-before.json exists already. It is your way back, so it was kept.' }
Set-CsTenantFederationConfiguration -AllowTeamsConsumer $false -AllowTeamsConsumerInbound $false -ErrorAction Stop
if ($now.AllowFederatedUsers) {
    $list = New-Object Collections.Generic.List[String]
    '<partner-domain>' | ForEach-Object { $list.Add($_) }
    Set-CsTenantFederationConfiguration -AllowedDomainsAsAList $list -ErrorAction Stop
} else { 'Chats with other organizations are off already. Not changed.' }
Get-CsTenantFederationConfiguration | Format-List AllowFederatedUsers, AllowedDomains, AllowTeamsConsumer, AllowTeamsConsumerInbound
}
