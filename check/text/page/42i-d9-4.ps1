Get-ADComputer -Filter 'Enabled -eq $true' -SearchBase '<department>' | ForEach-Object { Set-LapsADPasswordExpirationTime -Identity $_.DistinguishedName -WhenEffective (Get-Date) }
