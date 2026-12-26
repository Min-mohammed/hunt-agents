$sam = '<samAccountName>'
Disable-ADAccount -Identity $sam
1..2 | ForEach-Object {
    $pw = ConvertTo-SecureString ([guid]::NewGuid().Guid + 'aA1!') -AsPlainText -Force
    Set-ADAccountPassword -Identity $sam -Reset -NewPassword $pw
}
Update-MgUser -UserId '{{USER_ID}}' -AccountEnabled:$false
