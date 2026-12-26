# Uses Set-IrAccountState from step 2. In a new window, paste that function and set $log first.
& {
$before = @(Import-Csv '.\users-enabled-before.csv' -ErrorAction Stop)
$ring   = @(Get-Content '.\ring-1.txt' -ErrorAction Stop | ForEach-Object { $_.Trim() } | Where-Object { $_ })   # user principal names cleared to return
$wrong  = @($ring | Where-Object { $_ -notin $before.UserPrincipalName })
if ($wrong) { throw "Not in users-enabled-before.csv, so check them first: $($wrong -join ', ')" }
Set-IrAccountState @($before | Where-Object { $_.UserPrincipalName -in $ring } | ForEach-Object { $_.Id }) $true
}
