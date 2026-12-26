# The eight corrections, with the stand-ins, in the Windows PowerShell that people have
$ErrorActionPreference = 'Continue'
$here = $PSScriptRoot
foreach ($d in (Get-Location).Drive.Name, 'C', 'D') { if (Test-Path "${d}:\") { [void] (New-Item -ItemType Directory "${d}:\tmp" -Force) } }      # the stand-ins keep their lists in /tmp
$pairs = [ordered]@{ tied = 'ad-tied-keys'; link = 'cloud-link-accounts'; trust = 'ad-limit-trusts'; editors = 'gpo-list-editors'; ready = 'onprem-ready'; certs = 'ca-list-issued'; sites = 'iis-stop-sites'; keys = 'iis-machine-keys' }
foreach ($p in $pairs.GetEnumerator()) { "=================== $($p.Name), $($p.Value)"; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$here\stand\$($p.Name).ps1" "$here\scripts\$($p.Value).ps1" 2>&1 | Out-String -Width 220 }
exit 0
