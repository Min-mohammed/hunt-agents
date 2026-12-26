$domain = (Get-ADDomain).DNSRoot
Get-Content "\\$domain\SYSVOL\$domain\Policies\{31B2F340-016D-11D2-945F-00C04FB984F9}\MACHINE\Microsoft\Windows NT\SecEdit\GptTmpl.inf" |
    Select-String '^(MaxTicketAge|MaxServiceAge|MaxRenewAge)'
