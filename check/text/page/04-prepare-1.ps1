'{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}' | ForEach-Object {
    Get-MgUser -UserId $_ -Property Id, UserPrincipalName, AccountEnabled, OnPremisesSyncEnabled |
        Select-Object UserPrincipalName, AccountEnabled, OnPremisesSyncEnabled, Id
}
