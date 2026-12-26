Get-VMNetworkAdapter -VMName '<vm>' | Select-Object VMName, Name, SwitchName, MacAddress | Export-Csv '.\<vm>-network.csv' -NoTypeInformation
Get-VMNetworkAdapter -VMName '<vm>' | Disconnect-VMNetworkAdapter
# Undo: Connect-VMNetworkAdapter -VMName '<vm>' -SwitchName '<switch>'
