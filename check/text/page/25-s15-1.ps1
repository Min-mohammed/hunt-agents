Set-ADSyncScheduler -SyncCycleEnabled $false
Get-ADSyncScheduler | Format-List SyncCycleEnabled, StagingModeEnabled
Stop-Service ADSync
Get-Service ADSync | Format-List Status, StartType
