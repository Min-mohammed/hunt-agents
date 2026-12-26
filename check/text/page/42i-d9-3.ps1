Get-NetFirewallProfile -PolicyStore ActiveStore | Select-Object Name, Enabled
Get-NetFirewallRule -PolicyStore ActiveStore -DisplayName 'IR Stop spread*' | Select-Object DisplayName, Enabled, Action
