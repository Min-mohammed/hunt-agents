& {
$ErrorActionPreference = 'Stop'
$mine = 'IR - Block apps from attacker addresses', 'IR - Block apps at high risk', 'IR - Phishing-resistant MFA for administrators',
        'IR - MFA every time for risky sign-ins', 'IR - Block users at high risk', 'IR - Block device code flow', 'IR - Security info only from the corporate network'
$found = @(Get-MgIdentityConditionalAccessPolicy -All -ErrorAction Stop | Where-Object DisplayName -in $mine)
$failed = 0
foreach ($p in $found) {
    try {
        Update-MgIdentityConditionalAccessPolicy -ConditionalAccessPolicyId $p.Id -State 'disabled' -ErrorAction Stop | Out-Null
        "$(Get-Date -Format o) turned off $($p.DisplayName)"
    } catch { $failed++; "FAILED, still as it was: $($p.DisplayName). $($_.Exception.Message)" }
}
if (-not $found) { 'No policy has one of these names, so nothing was changed. Look for policies that were renamed.' }
elseif ($failed) { "FAILED: $failed of $($found.Count) policies are still as they were" }
else { "$($found.Count) policies turned off" }
}
