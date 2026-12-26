& {
$ErrorActionPreference = 'Stop'
if (Test-Path '.\apps-enabled-before.csv') { throw 'apps-enabled-before.csv exists already. It is your way back, so move it away before you make a new list.' }
$microsoft = 'f8cdef31-a31e-4b4a-93e4-5f571e91255a', '72f988bf-86f1-41af-91ab-2d7cd011db47'
# AI agents and their blueprints are left out here. Step 4 deals with them
$list = Get-MgServicePrincipal -All -ErrorAction Stop -Property Id, AppId, DisplayName, AccountEnabled, AppOwnerOrganizationId, ServicePrincipalType |
    Where-Object { $_.AccountEnabled -and $_.ServicePrincipalType -ne 'ManagedIdentity' -and $_.AppOwnerOrganizationId -notin $microsoft -and $_.AdditionalProperties.'@odata.type' -notlike '#microsoft.graph.agentIdentity*' } |
    Select-Object DisplayName, AppId, Id, ServicePrincipalType, AppOwnerOrganizationId |
    Sort-Object DisplayName
$list | Export-Csv '.\apps-enabled-before.csv' -NoTypeInformation
"$(@($list).Count) applications saved to apps-enabled-before.csv"
}
