New-NetFirewallRule -DisplayName 'IR deny metadata service' -Direction Outbound -Action Block -RemoteAddress 169.254.169.254
