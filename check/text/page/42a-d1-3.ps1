quser
# logoff <number from the list>
Get-SmbSession | Select-Object ClientUserName, ClientComputerName, NumOpens, SecondsExists
# Get-SmbSession -ClientUserName 'CORP\<name>' | Close-SmbSession -Force
