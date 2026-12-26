& {
$ErrorActionPreference = 'Stop'
Get-MgApplication -All -Property Id, AppId, DisplayName, CreatedDateTime, SignInAudience -ErrorAction Stop |
    Where-Object CreatedDateTime -gt ([datetime]'2026-10-01') | Sort-Object CreatedDateTime -Descending |
    ForEach-Object {
        $owners = Get-MgApplicationOwner -ApplicationId $_.Id -All -ErrorAction Stop | ForEach-Object { $_.AdditionalProperties.userPrincipalName }
        [pscustomobject]@{ Created = $_.CreatedDateTime; Name = $_.DisplayName; AppId = $_.AppId; Audience = $_.SignInAudience; Owners = $owners -join ', ' }
    }
}
