Set-VM -Name '<vm>' -CheckpointType Standard      # Standard includes memory. The default doesn't
Checkpoint-VM -Name '<vm>' -SnapshotName "IR $(Get-Date -Format 'yyyy-MM-dd HH-mm')"
