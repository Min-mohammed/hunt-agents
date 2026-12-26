# GitHub switches Defender off on its machines. This switches it on, the way a careful company has it: all protections, and every attack surface reduction rule set to block
$ErrorActionPreference = 'Continue'
"Windows PowerShell $($PSVersionTable.PSVersion) on $((Get-CimInstance Win32_OperatingSystem).Caption) $([Environment]::OSVersion.Version)"
$cmd = "$env:ProgramFiles\Windows Defender\MpCmdRun.exe"
foreach ($p in (Get-MpPreference).ExclusionPath) { Remove-MpPreference -ExclusionPath $p }
Set-MpPreference -DisableRealtimeMonitoring $false -DisableScriptScanning $false -DisableBehaviorMonitoring $false -DisableIOAVProtection $false -DisableBlockAtFirstSeen $false -DisableIntrusionPreventionSystem $false -DisableArchiveScanning $false -MAPSReporting Advanced -CloudBlockLevel High -PUAProtection Enabled -SubmitSamplesConsent NeverSend
# learn.microsoft.com/defender-endpoint/attack-surface-reduction-rules-reference. Without the rule for Office macros, which has nothing to do on a server
$rules = '56a863a9-875e-4185-98a7-b882c64b5ce5', '9e6c4e1f-7d60-472f-ba1a-a39ef669e4b2', 'e6db77e5-3df2-4cf1-b95a-636979351e5b', '7674ba52-37eb-4a4f-a9a1-f0f9a1619a2c', 'd4f940ab-401b-4efc-aadc-ad5f3c50688a', 'be9ba2d9-53ea-4cdc-84e5-9b1eeee46550', '01443614-cd74-433a-b99e-2ecdc07bfc25', '5beb7efe-fd9a-4556-801d-275e5ffc04cc', 'd3e037e1-3eb8-44c8-a917-57927947596d', '3b576869-a4ec-4529-8536-b80a7769e899', '75668c1f-73b5-4cf0-bb93-3ecf5cb7cc84', '26190899-1602-49e8-8b27-eb1d0a1ce869', 'd1e49aac-8f56-4280-b9ba-993a6d77406c', '33ddedf1-c6e0-47cb-833e-de6133960387', 'b2b3f03d-6a65-4f7b-a9c7-1c7ef74a9ba4', 'c0033c00-d16d-4114-a5a0-dc9b3a7d2ceb', 'c1db55ab-c21a-4637-bb3f-a12568109d35'
foreach ($r in $rules) { try { Add-MpPreference -AttackSurfaceReductionRules_Ids $r -AttackSurfaceReductionRules_Actions Enabled -ErrorAction Stop } catch { "rule ${r}: $($_.Exception.Message)" } }
& $cmd -SignatureUpdate | Select-Object -Last 3
foreach ($i in 1..30) { $s = Get-MpComputerStatus; if ($s.RealTimeProtectionEnabled) { break }; Start-Sleep 2 }
$s | Format-List AMRunningMode, AMServiceEnabled, RealTimeProtectionEnabled, BehaviorMonitorEnabled, IoavProtectionEnabled, AMProductVersion, AMEngineVersion, AntivirusSignatureVersion, AntivirusSignatureLastUpdated
$p = Get-MpPreference; $p | Format-List DisableRealtimeMonitoring, DisableScriptScanning, DisableBehaviorMonitoring, MAPSReporting, CloudBlockLevel, PUAProtection, ExclusionPath
"rules that block: $(@($p.AttackSurfaceReductionRules_Actions | Where-Object { $_ -eq 1 }).Count) of $($rules.Count)"
exit 0
