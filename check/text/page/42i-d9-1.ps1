Get-ADComputer -Filter 'Enabled -eq $true' -Properties OperatingSystem |
    Group-Object { ($_.DistinguishedName -split '(?<!\\),', 2)[1] }, { if ($_.OperatingSystem -like '*Server*') { 'server' } else { 'workstation' } } |
    Sort-Object Count -Descending | Format-Table Count, Name -AutoSize
