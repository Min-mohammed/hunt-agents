Connect-ExchangeOnline -ShowBanner:$false
'--- mailboxes that forward'
Get-EXOMailbox -ResultSize Unlimited -Properties ForwardingSmtpAddress, ForwardingAddress | Where-Object { $_.ForwardingSmtpAddress -or $_.ForwardingAddress } | Format-Table UserPrincipalName, ForwardingSmtpAddress, ForwardingAddress
'--- automatic forwarding to the outside. Off is what you want'
Get-HostedOutboundSpamFilterPolicy | Format-Table Name, AutoForwardingMode
'--- transport rules, newest change first'
Get-TransportRule -ResultSize Unlimited | Sort-Object WhenChanged -Descending | Format-Table Name, State, WhenChanged
'--- connectors. EFSkip values make the filter ignore a sender on the way in'
Get-InboundConnector  | Format-List Name, Enabled, WhenChanged, SenderIPAddresses, EFSkipLastIP, EFSkipIPs
Get-OutboundConnector | Format-List Name, Enabled, WhenChanged, SmartHosts, RecipientDomains
'--- people who can open someone else''s mailbox'
Get-EXOMailbox -ResultSize Unlimited | Get-EXOMailboxPermission | Where-Object { $_.User -ne 'NT AUTHORITY\SELF' -and -not $_.IsInherited } |
    Select-Object Identity, User, @{ n = 'AccessRights'; e = { $_.AccessRights -join ', ' } }, Deny | Export-Csv '.\mailbox-delegates.csv' -NoTypeInformation
