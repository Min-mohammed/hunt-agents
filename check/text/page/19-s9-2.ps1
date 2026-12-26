& {
$ErrorActionPreference = 'Stop'
$failed = @()
$fed = foreach ($a in Get-MgApplication -All -Property Id, DisplayName -ErrorAction Stop) {
    try {
        Get-MgApplicationFederatedIdentityCredential -ApplicationId $a.Id -All -ErrorAction Stop |
            Select-Object @{ n = 'App'; e = { $a.DisplayName } }, Name, Issuer, Subject, @{ n = 'AppObjectId'; e = { $a.Id } }, Id
    } catch { $failed += "$($a.DisplayName) $($a.Id)" }
}
$fed | Format-List
"$(@($fed).Count) federated credentials found. Apps that could not be read: $($failed.Count)"
$failed
}
