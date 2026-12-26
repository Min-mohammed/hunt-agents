#@if file
<#
.SYNOPSIS
    Puts back what contain-from-list.ps1 changed, the last change first.
.DESCRIPTION
    Without -Run it only prints what it would put back. It can't bring back sessions, passwords, keys, secrets, certificates or federated credentials.
    An account that was disabled in Active Directory stays disabled: this prints the command that enables it.
    A change that failed is skipped, so that this doesn't undo what somebody else did later.
    It restores what was there, so an address, an owner or a role that the attacker added comes back too. Do the practice run and read it first.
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
# It restores what was there. An owner, a role or an address that the attacker added comes back too, so read the practice run first
$Run  = __RUN__   # $false only prints what it would put back. $true does it
$Only = ''       # put back only the lines whose target contains this, such as one name
$File = Get-ChildItem -Path . -Filter 'contain-*-undo.jsonl' | Sort-Object LastWriteTime | Select-Object -Last 1 -ExpandProperty FullName   # the newest one here. For an earlier run, put its name here, in quotes
if (-not $File) { throw 'There is no contain-...-undo.jsonl file in this folder.' }
$how = 'change the line that starts with $File = to the name of that file, in quotes'
#@end
#@if file
$how = 'run this again with -File and its name'
#@end
$Tenant = '__TENANT__'
$ErrorActionPreference = 'Stop'
$all   = @(Get-Content -LiteralPath $File -Encoding UTF8 | Where-Object { $_.Trim() } | ForEach-Object { $_ | ConvertFrom-Json })
$void  = @($all | Where-Object { $_.failed } | ForEach-Object { $_.failed })
$lines = @($all | Where-Object { -not $_.failed -and (-not $Only -or $_.target -like "*$Only*") })
foreach ($line in $lines | Where-Object { $_.id -and $_.id -in $void }) { Write-Host "$($line.target): undo: $($line.action): skipped, because the change itself had failed. If it was a timeout, check it by hand" -ForegroundColor Magenta }
$lines = @($lines | Where-Object { -not $_.id -or $_.id -notin $void })
$others = @(Get-ChildItem -LiteralPath (Split-Path -Parent (Resolve-Path -LiteralPath $File).ProviderPath) | Where-Object { $_.Name -like 'contain-*-undo.jsonl' -and $_.Name -ne (Split-Path -Leaf $File) } | ForEach-Object { $_.Name })
$more   = "Each run has its own undo file, and this one puts back one run only. Also here: $($others -join ', '). Start with the newest. To put back another one, $how."
if ($others.Count) { Write-Host $more -ForegroundColor Magenta }
[array]::Reverse($lines)
Write-Host "$($lines.Count) changes to put back from $File"
if (@($lines | Where-Object { $_.plane -eq 'graph' }).Count) {
    $me = Get-MgContext
    $scopes = @(switch -Regex (@($lines | Where-Object { $_.plane -eq 'graph' } | ForEach-Object { $_.uri })) {
        '^/v1\.0/users/'                                     { 'User.Read.All', 'User.EnableDisableAccount.All'; continue }
        '^/v1\.0/devices/'                                   { 'Directory.AccessAsUser.All'; continue }
        '/appRoleAssignments'                                { 'AppRoleAssignment.ReadWrite.All', 'Application.Read.All'; continue }
        '/owners/'                                           { 'Application.ReadWrite.All', 'Directory.Read.All'; continue }
        default                                              { 'Application.ReadWrite.All' }
    }) | Select-Object -Unique
    if (-not $me -or ($me.AuthType -ne 'AppOnly' -and @($scopes | Where-Object { $_ -notin $me.Scopes }).Count)) {
        $ask = @{ Scopes = $scopes; NoWelcome = $true }
        if ($Tenant) { $ask.TenantId = $Tenant }
        Connect-MgGraph @ask | Out-Null
    }
    if ($Tenant -and (Get-MgContext).TenantId -ne $Tenant) { throw "Microsoft Graph is signed in to another tenant than $Tenant." }
}
if (@($lines | Where-Object { $_.plane -eq 'arm' }).Count) {
    if (-not (Get-AzContext)) { $ask = @{}; if ($Tenant) { $ask.Tenant = $Tenant }; Connect-AzAccount @ask | Out-Null }
    if ($Tenant -and (Get-AzContext).Tenant.Id -ne $Tenant) { throw "Azure is signed in to another tenant than $Tenant." }
}
$bad = 0; $hand = 0
foreach ($line in $lines) {
    $what = "$($line.target): undo: $($line.action)"
    if ($line.plane -eq 'hand') { Write-Host "$what`: LEFT: do this by hand: $($line.note)" -ForegroundColor Magenta; $hand++; continue }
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
Write-Host $(if ($Run) { "Finished. $bad failed, $hand left for you to do by hand." } else { 'Practice run. Nothing was changed.' })
if ($others.Count) { Write-Host $more -ForegroundColor Magenta }
#@if paste
}
#@end
