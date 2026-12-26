$v = (Get-Module Microsoft.Graph.Authentication -ListAvailable | Sort-Object Version -Descending)[0].Version
Install-Module Microsoft.Graph.Users -RequiredVersion $v -Scope CurrentUser -Force
