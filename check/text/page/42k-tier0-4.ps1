Get-VM '<vm>' | Get-NetworkAdapter | Select-Object Parent, Name, NetworkName, MacAddress | Export-Csv '.\<vm>-network.csv' -NoTypeInformation -Encoding UTF8
Get-VM '<vm>' | Get-NetworkAdapter | Set-NetworkAdapter -Connected:$false -StartConnected:$false -Confirm:$false
# Undo: the same line with -Connected:$true -StartConnected:$true
