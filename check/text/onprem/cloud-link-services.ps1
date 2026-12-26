& {
$Action  = 'look'                                 # 'look', 'stop' or 'start'
$Servers = @()                                    # leave empty for every server in the domain, or name them: 'sync01', 'pta01'
$File    = '.\cloud-link-services-before.csv'     # what ran before. 'start' only brings back what is in here

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -gt 5) { throw 'Use Windows PowerShell (powershell.exe) for this. It was only tested there.' }
if ((Get-Service NTDS -ErrorAction SilentlyContinue) -and -not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'This is a domain controller, so open PowerShell as administrator first.' }
if ($Action -notin 'look', 'stop', 'start') { throw "There is no action called '$Action'." }
Import-Module ActiveDirectory
function Read-List {      # Excel saves with semicolons in many countries, and can leave empty rows
    $comma = if ("$(Get-Content $File -TotalCount 1)" -match '^"?Computer"?;') { ';' } else { ',' }
    $rows  = @(Import-Csv $File -Delimiter $comma)
    $good  = @($rows | Where-Object { $_.Computer -and $_.Service })
    if ($rows -and -not $good) { throw "I can't read $File. Excel can save a list in a form like that. Nothing was changed." }
    $good
}
$before = @(if ($Action -eq 'start') { if (-not (Test-Path $File)) { throw "There is no $File here, so I don't know what ran before." }; Read-List })
if ($Action -eq 'start' -and -not $before) { "$File names no service, so there is nothing to start."; return }
if (-not $Servers) { $Servers = if ($Action -eq 'start') { @($before.Computer | Sort-Object -Unique) } else { @(Get-ADComputer -Filter 'OperatingSystem -like "*Server*" -and Enabled -eq $true' | ForEach-Object { if ($_.DNSHostName) { $_.DNSHostName } else { $_.Name } }) } }
$work = {
    param($Action, $Before)
    $known = @{
        ADSync = 'Entra Connect Sync'; AADConnectProvisioningAgent = 'Entra Cloud Sync'; AzureADConnectAuthenticationAgent = 'Pass-through authentication'
        WAPCSvc = 'Entra private network connector (application proxy)'; adfssrv = 'AD FS'; himds = 'Azure Arc'; GCArcService = 'Azure Arc policy'; ExtensionService = 'Azure Arc extensions'
        WindowsAzureGuestAgent = 'Azure VM agent (Run Command)'; RdAgent = 'Azure VM agent (Run Command)'
    }
    foreach ($s in Get-CimInstance Win32_Service | Where-Object { $known.ContainsKey($_.Name) }) {
        $problem = ''; $goal = ''
        try {
            $service = Get-Service $s.Name -ErrorAction Stop
            if ($Action -eq 'stop') { Set-Service $s.Name -StartupType Disabled -ErrorAction Stop; $goal = 'Stopped'; if ($service.Status -notin 'Stopped', 'StopPending') { $service.Stop() } }
            if ($Action -eq 'start') {
                $was = $Before | Where-Object { $_.Server -eq $env:COMPUTERNAME -and $_.Service -eq $s.Name }
                if ($was -and $was.StartMode -ne 'Disabled') { Set-Service $s.Name -StartupType $(if ($was.StartMode -eq 'Auto') { 'Automatic' } else { 'Manual' }) -ErrorAction Stop }
                if ($was -and $was.State -eq 'Running') { $goal = 'Running'; if ($service.Status -notin 'Running', 'StartPending') { $service.Start() } }
            }
            if ($goal) { try { $service.WaitForStatus($goal, '00:01:00') } catch { throw "After a minute it still isn't $($goal.ToLower()). Run 'look' in a while." } }      # one that hangs must not hold up the rest
        } catch { $problem = $_.Exception.Message }
        $now = Get-CimInstance Win32_Service -Filter "Name='$($s.Name)'"
        [pscustomobject]@{ Server = $env:COMPUTERNAME; What = $known[$s.Name]; Service = $s.Name; State = $s.State; StartMode = $s.StartMode; Now = "$($now.State), $($now.StartMode)"; RunsAs = $s.StartName; Problem = $problem }
    }
}
$ask = @{ ComputerName = $Servers; ScriptBlock = $work; ThrottleLimit = 100; ErrorAction = 'SilentlyContinue' }
if ($Action -eq 'stop') {      # write down what runs before anything stops. A second run adds what is new, and leaves the first record as it is
    $old = @(if (Test-Path $File) { Read-List }); $have = @($old | ForEach-Object { "$($_.Computer)/$($_.Service)" })
    $new = @(Invoke-Command @ask -ArgumentList 'look' | Select-Object @{ n = 'Computer'; e = { $_.PSComputerName } }, Server, Service, State, StartMode | Where-Object { "$($_.Computer)/$($_.Service)" -notin $have })
    if ($new) { $old + $new | Export-Csv $File -NoTypeInformation -Encoding UTF8 }
}
$found = @(Invoke-Command @ask -ArgumentList $Action, $before -ErrorVariable silent)
$found | Sort-Object Server, What | Format-Table Server, What, Service, @{ n = 'Before'; e = { "$($_.State), $($_.StartMode)" } }, Now, RunsAs -AutoSize
$found | Where-Object Problem | ForEach-Object { "FAILED on $($_.Server), $($_.Service): $($_.Problem)" }
"$($Servers.Count) servers asked."
if ($silent) { "$(@($silent).Count) didn't answer, so check these by hand:"; $silent | ForEach-Object { "  $(if ($_.OriginInfo.PSComputerName) { $_.OriginInfo.PSComputerName } else { $_.TargetObject }): $("$($_.Exception.Message)".Split([Environment]::NewLine)[0])" } }
}
