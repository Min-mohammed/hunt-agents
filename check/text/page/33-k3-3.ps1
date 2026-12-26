$names = Import-Csv '.\users-enabled-before.csv' | Group-Object Id -AsHashTable -AsString
Import-Csv (Get-ChildItem '.\disable-*.csv' | Sort-Object LastWriteTime | Select-Object -Last 1) -Header Time, Id, Status |
    Group-Object Id | ForEach-Object { $_.Group[-1] } | Where-Object { [int]$_.Status -ge 400 } |
    Select-Object Status, Id, @{ n = 'User'; e = { $names[$_.Id].UserPrincipalName } }
