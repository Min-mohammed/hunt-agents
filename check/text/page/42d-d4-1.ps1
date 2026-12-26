$name = '<Name>'
$lsa  = 'HKLM:\SYSTEM\CurrentControlSet\Control\Lsa'
$done = foreach ($list in @($lsa, 'Notification Packages'), @($lsa, 'Security Packages'), @("$lsa\OSConfig", 'Security Packages'), @($lsa, 'Authentication Packages')) {
    $all  = @((Get-ItemProperty $list[0] -ErrorAction SilentlyContinue).($list[1]))
    $keep = @($all | Where-Object { ("$_".Trim('" ') -replace '\.dll$') -ne $name })
    if ($keep.Count -lt $all.Count) {
        Set-ItemProperty $list[0] -Name $list[1] -Value $keep
        "$($list[1]): was $($all -join ', '). Now $($keep -join ', ')"
    }
}
if ($done) { $done; 'Now restart this controller. Until then the program stays loaded.' } else { "No list has a program called '$name'." }
