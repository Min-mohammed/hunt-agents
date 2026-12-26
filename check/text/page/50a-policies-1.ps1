$corp = New-MgIdentityConditionalAccessNamedLocation -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    displayName   = 'IR - Corporate network'
    isTrusted     = $false
    ipRanges      = @(@{ '@odata.type' = '#microsoft.graph.iPv4CidrRange'; cidrAddress = '{{IR_EGRESS}}' })
}
$bad = New-MgIdentityConditionalAccessNamedLocation -BodyParameter @{
    '@odata.type' = '#microsoft.graph.ipNamedLocation'
    displayName   = 'IR - Attacker addresses'
    isTrusted     = $false
    ipRanges      = @(@{ '@odata.type' = '#microsoft.graph.iPv4CidrRange'; cidrAddress = '{{ATTACKER_IP}}/32' })
}
$corp, $bad | Select-Object Id, DisplayName
