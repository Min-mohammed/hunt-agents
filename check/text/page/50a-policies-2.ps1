& {
$ErrorActionPreference = 'Stop'
$new = '<address>/32'
$bad = Get-MgIdentityConditionalAccessNamedLocation -All -ErrorAction Stop | Where-Object DisplayName -eq 'IR - Attacker addresses' | Select-Object -First 1
if (-not $bad) { throw 'Stopped. There is no location with the name IR - Attacker addresses, so make it first.' }
$all = @($bad.AdditionalProperties.ipRanges | ForEach-Object { $_.cidrAddress }) + $new | Select-Object -Unique
Update-MgIdentityConditionalAccessNamedLocation -NamedLocationId $bad.Id -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    ipRanges      = @($all | ForEach-Object { @{ '@odata.type' = $(if ($_ -match ':') { '#microsoft.graph.iPv6CidrRange' } else { '#microsoft.graph.iPv4CidrRange' }); cidrAddress = $_ } })
} -ErrorAction Stop
"$($all.Count) addresses on the list"
}
