Install-WindowsFeature Windows-Server-Backup | Out-Null
wbadmin start systemstatebackup -backupTarget:E: -quiet
wbadmin get versions -backupTarget:E:
