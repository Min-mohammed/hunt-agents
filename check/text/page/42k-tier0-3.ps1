Get-VMNetworkAdapter -VMName '<vm>' | Select-Object VMName, Name, SwitchName, MacAddress | Export-Csv '.\<vm>-network.csv' -NoTypeInformation -Encoding UTF8
Get-VMNetworkAdapter -VMName '<vm>' | Disconnect-VMNetworkAdapter
# Undo: Connect-VMNetworkAdapter -VMName '<vm>' -SwitchName '<switch>'
