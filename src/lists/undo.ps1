#@if file
<#
.SYNOPSIS
    Puts back what contain-from-list.ps1 changed, the last change first.
.DESCRIPTION
    Without -Run it only prints what it would put back. It can't bring back sessions, passwords, keys, secrets or certificates.
    It restores exactly what was there, so an address or an owner that the attacker added comes back too. Read the file first.
.EXAMPLE
    .\undo-containment.ps1 -File .\contain-20261225-180000-undo.jsonl
.EXAMPLE
    .\undo-containment.ps1 -File .\contain-20261225-180000-undo.jsonl -Only vault -Run
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string] $File,
    [string] $Only = '',   # put back only the lines whose target contains this, such as one name
    [switch] $Run          # without this, nothing changes
)
#@end
#@if paste
& {
$Run  = __RUN__   # $false only prints what it would put back. $true does it
$Only = ''       # put back only the lines whose target contains this, such as one name
$File = Get-ChildItem -Path . -Filter 'contain-*-undo.jsonl' | Sort-Object LastWriteTime | Select-Object -Last 1 -ExpandProperty FullName   # the newest one here
if (-not $File) { throw 'There is no contain-...-undo.jsonl file in this folder.' }
#@end
$Tenant = '__TENANT__'
$ErrorActionPreference = 'Stop'
$lines = @(Get-Content -LiteralPath $File -Encoding UTF8 | Where-Object { $_.Trim() } | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { -not $Only -or $_.target -like "*$Only*" })
[array]::Reverse($lines)
Write-Host "$($lines.Count) changes to put back from $File"
if (@($lines | Where-Object { $_.plane -eq 'graph' }).Count) {
    $me = Get-MgContext
    $scopes = @(switch -Regex (@($lines | Where-Object { $_.plane -eq 'graph' } | ForEach-Object { $_.uri })) {
        '^/v1\.0/users/'                                     { 'User.Read.All', 'User.EnableDisableAccount.All'; continue }
        '^/v1\.0/devices/'                                   { 'Directory.AccessAsUser.All'; continue }
        '/appRoleAssignments'                                { 'AppRoleAssignment.ReadWrite.All'; continue }
        default                                              { 'Application.ReadWrite.All' }
    }) | Select-Object -Unique
    if (-not $me -or ($me.AuthType -ne 'AppOnly' -and @($scopes | Where-Object { $_ -notin $me.Scopes }).Count)) {
        $how = @{ Scopes = $scopes; NoWelcome = $true }
        if ($Tenant) { $how.TenantId = $Tenant }
        Connect-MgGraph @how | Out-Null
    }
    if ($Tenant -and (Get-MgContext).TenantId -ne $Tenant) { throw "Microsoft Graph is signed in to another tenant than $Tenant." }
}
if (@($lines | Where-Object { $_.plane -eq 'arm' }).Count) {
    if (-not (Get-AzContext)) { $how = @{}; if ($Tenant) { $how.Tenant = $Tenant }; Connect-AzAccount @how | Out-Null }
    if ($Tenant -and (Get-AzContext).Tenant.Id -ne $Tenant) { throw "Azure is signed in to another tenant than $Tenant." }
}
$bad = 0
foreach ($line in $lines) {
    $what = "$($line.target): undo: $($line.action)"
    if ($line.uri -notmatch '^/(v1\.0|subscriptions|providers)/') { Write-Host "$what`: skipped, this line isn't from the script" -ForegroundColor Red; $bad++; continue }
    if (-not $Run) { Write-Host "$what`: would do this" -ForegroundColor Yellow; continue }
    $json = if ($null -ne $line.body) { ConvertTo-Json -InputObject $line.body -Depth 30 -Compress }
    try {
        if ($line.plane -eq 'graph') {
            $call = @{ Method = $line.method; Uri = "https://graph.microsoft.com$($line.uri)" }
            if ($json) { $call.Body = $json; $call.ContentType = 'application/json' }
            Invoke-MgGraphRequest @call | Out-Null
        } else {
            $call = @{ Method = $line.method; Path = $line.uri }
            if ($json) { $call.Payload = $json }
            $answer = Invoke-AzRestMethod @call
            if ([int]$answer.StatusCode -ge 400) { throw "$([int]$answer.StatusCode) $($answer.Content)" }
        }
        Write-Host "$what`: done" -ForegroundColor Green
    } catch {
        $why = "$($_.ErrorDetails.Message) $($_.Exception.Message)" -replace '\s+', ' '
        if ($why -match 'RoleAssignmentExists|already exist') { Write-Host "$what`: already there" } else { $bad++; Write-Host "$what`: FAILED: $why" -ForegroundColor Red }
    }
}
Write-Host $(if ($Run) { "Finished. $bad failed." } else { 'Practice run. Nothing was changed.' })
#@if paste
}
#@end
