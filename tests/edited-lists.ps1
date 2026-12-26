# Scenario 12 has two scripts that read a list which people change by hand first. They have to understand it however it was saved. For tests/agents.mjs
param($Page)
$ErrorActionPreference = 'Stop'
$blocks = [regex]::Matches((Get-Content $Page -Raw), '(?ms)^```powershell[^\n]*title="([^"]+)"[^\n]*\n(.*?)^```$')
function Block($Title) {
    $b = @($blocks | Where-Object { $_.Groups[1].Value -eq $Title }); if ($b.Count -ne 1) { throw "not on the page: $Title" }
    [scriptblock]::Create($b[0].Groups[2].Value.Replace('{{BREAKGLASS_1}}', $id.glass).Replace('{{BREAKGLASS_2}}', '99999999-0000-4000-8000-000000000002').Replace('{{RESPONDER_ID}}', '99999999-0000-4000-8000-000000000003'))
}
$global:id = @{ anna = '11111111-0000-4000-8000-000000000001'; ben = '11111111-0000-4000-8000-000000000002'; carl = '11111111-0000-4000-8000-000000000003'; app = '22222222-0000-4000-8000-000000000001'; glass = '99999999-0000-4000-8000-000000000001' }

# a pretend Microsoft Graph. $did is what it was told to do
function Hold($Who, $Name, $Role, $Type = 'user') { [pscustomobject]@{ Id = "$Who-$Role"; RoleDefinitionId = $Role; DirectoryScopeId = '/'; PrincipalId = $global:id[$Who]; Principal = [pscustomobject]@{ AdditionalProperties = @{ displayName = $Name; '@odata.type' = "#microsoft.graph.$Type" } } } }
function Get-MgRoleManagementDirectoryRoleDefinition { [pscustomobject]@{ Id = 'admin'; DisplayName = 'Global Administrator'; IsPrivileged = $true }; [pscustomobject]@{ Id = 'reader'; DisplayName = 'Directory Readers'; IsPrivileged = $false } }
function Get-MgRoleManagementDirectoryRoleAssignment { Hold anna 'Anna; helpdesk' admin; Hold glass 'Glass' admin; Hold app 'Backup, app' admin servicePrincipal }
function Get-MgRoleManagementDirectoryRoleEligibilitySchedule { Hold ben 'Ben "Benny"' reader }
function Remove-MgRoleManagementDirectoryRoleAssignment { param($UnifiedRoleAssignmentId, $ErrorAction) if (-not $UnifiedRoleAssignmentId) { throw 'no Id' }; $global:did += "removed $UnifiedRoleAssignmentId" }
function New-MgRoleManagementDirectoryRoleEligibilityScheduleRequest { param($BodyParameter, $ErrorAction) if (-not $BodyParameter.principalId) { throw 'no principalId' }; $global:did += "$($BodyParameter.action) $($BodyParameter.principalId) $($BodyParameter.roleDefinitionId) $($BodyParameter.directoryScopeId)" }
function Get-MgUser { param($UserId, $Property, $ErrorAction) [pscustomobject]@{ Id = $UserId; UserPrincipalName = $UserId; AccountEnabled = $true; OnPremisesSyncEnabled = $null } }
function Update-MgUser { param($UserId, $BodyParameter, $AccountEnabled, $ErrorAction) if (-not $BodyParameter) { $global:did += "off $UserId" } }
function Update-MgPolicyAuthorizationPolicy { }
function Revoke-MgUserSignInSession { }

function Check($Got, $Want, $Name) { if ("$Got" -eq "$Want") { "PASS $Name" } else { "FAIL $Name -- got: $("$Got" -replace '\s+', ' ')" } }
function Run($Block) { $global:did = @(); $script:said = try { & $Block | Out-String -Width 400 } catch { "$_" } }
Set-Location (New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()))).FullName
$remove = Block 'Remove the active and eligible assignments left in the file'; $off = Block 'Switch off every administrator in the file, reset the password and end the sessions'
[void] (& (Block 'List active and eligible holders of every directory role')); $made = @(Get-Content privileged-holders.csv)
$byHand = [regex]::Match((Get-Content $Page -Raw), 'Add this line for each of them[^`]*`([^`]+)`').Groups[1].Value.Replace('<object-id>', $id.carl)      # the line that the page tells people to add
function Save($Lines, $By) {      # Excel puts quotes only where they're needed, takes the separator of the country, and leaves emptied lines
    $split = @{ 'Excel with commas' = ','; 'Excel with semicolons' = ';' }[$By]; if (-not $split) { return $Lines }
    $names = @($made[0].Trim('"') -split '","')
    $names -join $split; $Lines | ConvertFrom-Csv | ForEach-Object { $row = $_; ($names | ForEach-Object { $v = "$($row.$_)"; if ($v -match "[`"$split]") { '"' + $v.Replace('"', '""') + '"' } else { $v } }) -join $split }; $split * ($names.Count - 1)
}
foreach ($how in 'a text editor', 'Excel with commas', 'Excel with semicolons') {
    Save @($made | Where-Object { $_ -notlike '*Backup*' }) $how | Set-Content privileged-holders-to-remove.csv; Run $remove
    Check ($did -join ', ') "removed anna-admin, adminRemove $($id.ben) reader /" "a list from ${how}: the two who are left in it lose their role"
    Check ($said -match 'KEPT ' -and $said -notmatch 'FAILED') True '  the emergency account is kept, and nothing fails'
    Remove-Item administrators-before.csv -ErrorAction Ignore; Save (@($made) + $byHand) $how | Set-Content privileged-holders.csv; Run $off
    Check (($did | Sort-Object) -join ', ') "off $($id.anna), off $($id.ben), off $($id.carl)" '  all three people go off, also the one added by hand'
    Check ($said -match '3 of 3 done\. 0 FAILED') True '  and it says so'
}
# Where Excel expects semicolons, it opens the file with each line in one cell, and saves it like that
$made | ForEach-Object { '"' + ($_ -replace '^"([^"]*)"', '$1').Replace('"', '""') + '"' } | Tee-Object privileged-holders.csv | Set-Content privileged-holders-to-remove.csv
Run $remove; Check "$did $($said -match 'could be read, so nothing was removed')" ' True' 'each line in one cell: nobody loses a role, and it says so'
Run $off; Check "$did $($said -match 'Nothing was changed')" ' True' '  nobody goes off, and it says so'
