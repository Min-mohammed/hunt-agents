& {
$ErrorActionPreference = 'Stop'
$sp  = @(Get-MgServicePrincipal -Filter "displayName eq '<cloud-sync-configuration-name>'" -ErrorAction Stop)
if ($sp.Count -ne 1) { throw "$($sp.Count) service principals have this name, and there should be one. Nothing was paused." }
$job = @(Get-MgServicePrincipalSynchronizationJob -ServicePrincipalId $sp[0].Id -ErrorAction Stop)
foreach ($j in $job) { Suspend-MgServicePrincipalSynchronizationJob -ServicePrincipalId $sp[0].Id -SynchronizationJobId $j.Id -ErrorAction Stop; "paused $($j.Id)" }
"$($job.Count) jobs paused"
}
