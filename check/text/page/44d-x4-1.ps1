New-LocalUser 'ir-host' -Password (Read-Host 'A new password' -AsSecureString) -PasswordNeverExpires | Out-Null
Add-LocalGroupMember -SID 'S-1-5-32-544' -Member 'ir-host'
