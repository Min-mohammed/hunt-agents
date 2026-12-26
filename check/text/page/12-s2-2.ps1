& {
$ErrorActionPreference = 'Stop'
$bad = 0
# Read both lists first. If one can't be read, nothing is removed
$app       = Get-MgApplication -Filter "appId eq '{{APP_ID}}'" -ErrorAction Stop
$appOwners = @(if ($app) { Get-MgApplicationOwner -ApplicationId $app.Id -All -ErrorAction Stop })
$spOwners  = @(Get-MgServicePrincipalOwner -ServicePrincipalId '{{SP_ID}}' -All -ErrorAction Stop)
foreach ($id in $appOwners.Id) {
    try { Remove-MgApplicationOwnerByRef -ApplicationId $app.Id -DirectoryObjectId $id -ErrorAction Stop; "$(Get-Date -Format o) removed app owner $id" }
    catch { $bad++; "$(Get-Date -Format o) FAILED  app owner $id is still there: $_" }
}
foreach ($id in $spOwners.Id) {
    try { Remove-MgServicePrincipalOwnerByRef -ServicePrincipalId '{{SP_ID}}' -DirectoryObjectId $id -ErrorAction Stop; "$(Get-Date -Format o) removed service principal owner $id" }
    catch { $bad++; "$(Get-Date -Format o) FAILED  service principal owner $id is still there: $_" }
}
if ($bad) { "FAILED: $bad owners are still there" } else { "Done. $($appOwners.Count + $spOwners.Count) owners removed" }
}
