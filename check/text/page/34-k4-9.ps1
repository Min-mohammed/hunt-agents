$clients = [ordered]@{
    'Azure CLI'                          = '04b07795-8ddb-461a-bbee-02f9e1bf7b46'
    'Azure PowerShell'                   = '1950a258-227b-4e31-a9cf-717495945fc2'
    'Microsoft Graph Command Line Tools' = '14d82eec-204b-4c2f-b7e8-296a70dab67e'
    'Graph Explorer'                     = 'de8bc8b5-d9f9-48b1-a8ad-b748da725064'
}
foreach ($name in $clients.Keys) {
    try {
        $sp = Get-MgServicePrincipal -Filter "appId eq '$($clients[$name])'" -ErrorAction Stop
        if (-not $sp) { $sp = New-MgServicePrincipal -AppId $clients[$name] -ErrorAction Stop }
        Update-MgServicePrincipal -ServicePrincipalId $sp.Id -AccountEnabled:$false -ErrorAction Stop
        "$(Get-Date -Format o) disabled $name, shown in this tenant as $($sp.DisplayName)"
    } catch { "$(Get-Date -Format o) FAILED ${name}: $($_.Exception.Message)" }
}
