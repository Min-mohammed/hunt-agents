& {
$ErrorActionPreference = 'Stop'
if (Test-Path '.\users-enabled-before.csv') { throw 'users-enabled-before.csv exists already. It is your way back, so move it away before you make a new list.' }
$list = Get-MgUser -All -ErrorAction Stop -Property Id, UserPrincipalName, UserType, AccountEnabled, OnPremisesSyncEnabled |
    Where-Object AccountEnabled |
    Select-Object Id, UserPrincipalName, UserType, OnPremisesSyncEnabled
$list | Export-Csv '.\users-enabled-before.csv' -NoTypeInformation
"$(@($list).Count) enabled accounts saved to users-enabled-before.csv"
}
