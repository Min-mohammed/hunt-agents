Get-NetFirewallProfile -PolicyStore ActiveStore | Format-Table Name, Enabled
Get-NetFirewallRule -PolicyStore ActiveStore -DisplayName 'IR Stop spread*' | Format-Table DisplayName, Enabled, Action
