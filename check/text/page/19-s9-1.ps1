& {
$ErrorActionPreference = 'Stop'
$since = [datetime]'2026-10-01'
$apps  = Get-MgApplication -All -Property Id, AppId, DisplayName, PasswordCredentials, KeyCredentials -ErrorAction Stop
$sps   = Get-MgServicePrincipal -All -Property Id, AppId, DisplayName, ServicePrincipalType, PasswordCredentials, KeyCredentials -ErrorAction Stop
$found = foreach ($o in @($apps) + @($sps)) {
    foreach ($c in @($o.PasswordCredentials) + @($o.KeyCredentials)) {
        if ($c.StartDateTime -gt $since) {
            [pscustomobject]@{
                Added = $c.StartDateTime; Expires = $c.EndDateTime; KeyId = $c.KeyId; Label = $c.DisplayName
                Object = $o.DisplayName; AppId = $o.AppId; ObjectId = $o.Id
                On = if ($o.ServicePrincipalType -eq 'ManagedIdentity') { 'Managed identity' } elseif ($o.ServicePrincipalType) { 'Service principal' } else { 'App registration' }
            }
        }
    }
}
$found | Sort-Object Added -Descending | Tee-Object -Variable list | Format-Table Added, On, Object, Label, KeyId
$file = ".\new-credentials-$(Get-Date -Format 'yyyyMMdd-HHmmss').csv"   # it also holds the object IDs you need to remove them
if ($list) { $list | Export-Csv $file -NoTypeInformation -ErrorAction Stop; "Saved to $file" } else { 'None found.' }
}
