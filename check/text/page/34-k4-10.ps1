# Uses Set-IrAppState from step 3. In a new window, paste that function and set $log first.
& {
$rows    = @(Import-Csv '.\apps-enabled-before.csv' -ErrorAction Stop)
$cleared = @(Get-Content '.\cleared-apps.txt' -ErrorAction Stop | ForEach-Object { $_.Trim() } | Where-Object { $_ })   # application IDs
$wrong   = @($cleared | Where-Object { $_ -notin $rows.AppId })
if ($wrong) { throw "Not in apps-enabled-before.csv, so check them first: $($wrong -join ', ')" }
Set-IrAppState @($rows | Where-Object { $_.AppId -in $cleared } | ForEach-Object { $_.Id }) $true
}
