& {
$ErrorActionPreference = 'Stop'
$id  = '{{USER_ID}}'
$was = @(Import-Csv '.\administrators-before.csv' -ErrorAction Stop | Where-Object { $_.Id -eq $id })
if ($was.Count -ne 1 -or $was[0].AccountEnabled -ne 'True') { throw 'This account is not in administrators-before.csv, or it was off before. Nothing was changed.' }
Update-MgUser -UserId $id -AccountEnabled:$true -ErrorAction Stop
"$(Get-Date -Format o) switched on $($was[0].UserPrincipalName) $id"
}
