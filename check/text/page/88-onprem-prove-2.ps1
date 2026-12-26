$before = '.\ad-state-<before>'; $after = '.\ad-state-<after>'
function Read-State($File) { Import-Csv $File | Select-Object * -ExcludeProperty LastSignIn, Changed, whenChanged | ForEach-Object { $_.PSObject.Properties.Value -join ' | ' } }
foreach ($name in 'users', 'group-members', 'ticket-keys', 'rights-on-the-domain', 'policy-links', 'trusts', 'controllers') {
    $a = [Collections.Generic.HashSet[string]] @(Read-State "$before\$name.csv")
    $b = [Collections.Generic.HashSet[string]] @(Read-State "$after\$name.csv")
    "== $name"
    $a | Where-Object { -not $b.Contains($_) } | ForEach-Object { "gone: $_" }
    $b | Where-Object { -not $a.Contains($_) } | ForEach-Object { "new:  $_" }
}
