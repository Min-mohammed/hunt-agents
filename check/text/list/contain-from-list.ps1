<#
.SYNOPSIS
    Contains the users, apps and Azure resources listed in a .csv file.
.DESCRIPTION
    Without -Run it only looks, and prints what it would do. With -Run it makes the changes.
    It writes a log, and a file to undo what can be undone, in the folder you run it from.
    Made with Hunt ARTEX. You are responsible for what you run. Read it first.
.EXAMPLE
    .\contain-from-list.ps1 -Path .\list.csv
.EXAMPLE
    .\contain-from-list.ps1 -Path .\list.csv -Run
.EXAMPLE
    .\contain-from-list.ps1 -Path .\people.csv -Type user -Run
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string] $Path,   # the .csv file, one row for each thing to contain
    [ValidateSet('', 'user', 'app', 'identity', 'vault', 'storage', 'vm', 'webapp', 'other')]
    [string] $Type = '',                             # what the rows are, for rows that don't say so themselves
    [switch] $Run                                    # without this, nothing changes
)

# ---------- settings ----------
$Tenant = 'cccccccc-0000-4000-8000-000000000001'   # the script stops if you're signed in to another tenant
$Keep   = @('99999999-0000-4999-8999-000000000001')   # object IDs that are never touched, such as your emergency accounts
$Own    = @()   # the object ID of the account you run this with. Fill it in only if the script says that it can't look it up
$Do     = @{
    user     = @('disable', 'revoke', 'roles')
    app      = @('disable', 'roles', 'owners')
    identity = @('roles', 'permissions')
    vm       = @('isolate', 'roles')
    webapp   = @('stop', 'passwords', 'roles')
    vault    = @('close')
    storage  = @('close', 'refuse')
    other    = @('close')
}

# ---------- shared parts ----------
$ErrorActionPreference = 'Stop'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$here  = (Get-Location).ProviderPath
$log   = Join-Path $here "contain-$stamp.csv"
$undoFile = Join-Path $here "contain-$stamp-undo.jsonl"
$csv   = @{ LiteralPath = $log; Append = $true; Encoding = 'UTF8' }   # a literal path, because a folder can have [brackets] in its name
if ($PSVersionTable.PSVersion.Major -lt 6) { $csv.NoTypeInformation = $true }   # newer versions warn about it
$tally = @{ change = 0; failed = 0; left = 0; unlogged = 0 }
$GUID  = '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'

function Write-Step([string] $Kind, [string] $Target, [string] $Action, [string] $Result) {
    $color = switch -Regex ($Result) { '^FAILED' { 'Red'; break } '^LEFT' { 'Magenta'; break } '^would' { 'Yellow'; break } '^done' { 'Green'; break } default { 'Gray' } }
    if ($Result -match '^FAILED') { $tally.failed++ } elseif ($Result -match '^LEFT') { $tally.left++ } elseif ($Result -match '^(would|done)') { $tally.change++ }
    Write-Host ('{0,-9}{1}: {2}: {3}' -f $Kind, $Target, $Action, $Result) -ForegroundColor $color
    $safe = $Target -replace '^(?=[=+@\-])', "'"   # so that a spreadsheet doesn't take a name for a formula
    $row = [pscustomobject]@{ Time = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'); Kind = $Kind; Target = $safe; Action = $Action; Result = $Result }
    try { $row | Export-Csv @csv }   # a log that is open in Excel must not stop the containment
    catch { $tally.unlogged++; Write-Host "The log can't be written, so the line above is only in this window: $(Get-Reason $_)" -ForegroundColor Magenta }
}
function Get-Reason($Problem) {
    $text = "$($Problem.ErrorDetails.Message) $($Problem.Exception.Message)"
    if ($text -match '"message"\s*:\s*"((?:[^"\\]|\\.)+)"') { $text = $Matches[1] }
    ($text -replace '\s+', ' ').Trim() -replace '^(.{220}).+$', '$1...'
}
# One call to Microsoft Graph or to Azure Resource Manager. An error always throws
function Invoke-Api([string] $Plane, [string] $Method, [string] $Uri, $Body) {
    $json = if ($null -ne $Body) { ConvertTo-Json -InputObject $Body -Depth 30 -Compress }
    if ($Plane -eq 'graph') {
        $call = @{ Method = $Method; Uri = "https://graph.microsoft.com$Uri"; OutputType = 'PSObject' }
        if ($json) { $call.Body = $json; $call.ContentType = 'application/json' }
        return Invoke-MgGraphRequest @call
    }
    $call = @{ Method = $Method; Path = $Uri }
    if ($json) { $call.Payload = $json }
    $answer = Invoke-AzRestMethod @call
    if ([int]$answer.StatusCode -ge 400) { throw "$([int]$answer.StatusCode) $($answer.Content)" }
    if ($answer.Content) { $answer.Content | ConvertFrom-Json }
}
function Test-Gone($Problem) { "$($Problem.ErrorDetails.Message) $($Problem.Exception.Message)" -match '\b404\b|NotFound' }
function Get-All([string] $Plane, [string] $Uri) {
    while ($Uri) {
        $page = Invoke-Api $Plane GET $Uri
        $page.value
        $next = if ($Plane -eq 'graph') { $page.'@odata.nextLink' } else { $page.nextLink }
        $Uri = "$next" -replace '^https://[^/]+'
    }
}
# The way back is written down before the change. If the change then fails, a second line tells the undo to leave it alone
function Save-Undo([hashtable] $Entry) {
    $Entry.id = [guid]::NewGuid().Guid
    ConvertTo-Json -InputObject $Entry -Depth 30 -Compress | Add-Content -LiteralPath $undoFile -Encoding UTF8
    $Entry.id
}
function Skip-Undo([string] $Id) {
    if (-not $Id) { return }
    try { ConvertTo-Json -InputObject @{ failed = $Id } -Compress | Add-Content -LiteralPath $undoFile -Encoding UTF8 }
    catch { Write-Host "The next change failed, and that couldn't be noted in the undo file, so the undo will try to put it back too: $(Get-Reason $_)" -ForegroundColor Magenta }
}
# Every change goes through here: it's only named in a practice run
function Invoke-Cut([string] $Kind, [string] $Target, [string] $Action, [string] $Plane, [string] $Method, [string] $Uri, $Body, $Undo) {
    if (-not $Run) { Write-Step $Kind $Target $Action 'would do this'; return }
    $mark = if ($Undo) { Save-Undo @{ target = "$Kind $Target"; action = $Action; plane = $Plane; method = $Undo.method; uri = $Undo.uri; body = $Undo.body } }
    try { Invoke-Api $Plane $Method $Uri $Body | Out-Null }
    catch { Skip-Undo $mark; Write-Step $Kind $Target $Action "FAILED: $(Get-Reason $_)"; return }
    Write-Step $Kind $Target $Action 'done'
}
# Not named Connect-Graph: Microsoft's module has a command with that name, and it would run instead of this
function Open-Graph([string[]] $Scopes) {
    if (-not (Get-Command Invoke-MgGraphRequest -ErrorAction SilentlyContinue)) { throw 'A module is missing. Run: Install-Module Microsoft.Graph.Authentication -Scope CurrentUser' }
    $me = Get-MgContext
    if (-not $me -or ($me.AuthType -ne 'AppOnly' -and @($Scopes | Where-Object { $_ -notin $me.Scopes }).Count)) {
        $how = @{ Scopes = $Scopes; NoWelcome = $true }
        if ($Tenant) { $how.TenantId = $Tenant }
        Connect-MgGraph @how | Out-Null
        $me = Get-MgContext
    }
    if ($Tenant -and $me.TenantId -ne $Tenant) { throw "Microsoft Graph is signed in to tenant $($me.TenantId), and this script is for $Tenant. Run Disconnect-MgGraph first." }
}
function Open-Azure {
    if (-not (Get-Command Invoke-AzRestMethod -ErrorAction SilentlyContinue)) { throw 'A module is missing. Run: Install-Module Az.Accounts -Scope CurrentUser' }
    if (-not (Get-AzContext)) {
        $how = @{}
        if ($Tenant) { $how.Tenant = $Tenant }
        Connect-AzAccount @how | Out-Null
    }
    $in = (Get-AzContext).Tenant.Id
    if ($Tenant -and $in -ne $Tenant) { throw "Azure is signed in to tenant $in, and this script is for $Tenant. Run Connect-AzAccount -Tenant $Tenant first." }
}
$azure = @{ subs = $null; roles = @{} }
function Search-Azure([string] $Query) {
    if ($null -eq $azure.subs) { $azure.subs = @(Get-All arm '/subscriptions?api-version=2022-12-01' | ForEach-Object { $_.subscriptionId }) }
    if (-not $azure.subs.Count) { throw "This account sees no Azure subscription, so nothing can be looked up there." }
    $skip = $null
    do {
        $options = @{ resultFormat = 'objectArray'; authorizationScopeFilter = 'AtScopeAboveAndBelow'; '$top' = 1000 }
        if ($skip) { $options['$skipToken'] = $skip }
        for ($try = 0; ; $try++) {   # Azure allows about 15 searches in 5 seconds, and answers 429 to the rest
            try { $page = Invoke-Api arm POST '/providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01' @{ subscriptions = $azure.subs; query = $Query; options = $options }; break }
            catch { if ($try -ge 3 -or "$($_.Exception.Message)" -notmatch '\b429\b') { throw } }
            Start-Sleep -Seconds 5
        }
        $page.data
        $skip = $page.'$skipToken'
    } while ($skip)
}
function Get-RoleName([string] $Id) {
    $guid = $Id.Split('/')[-1]
    if (-not $azure.roles[$guid]) { $azure.roles[$guid] = try { (Invoke-Api arm GET "/providers/Microsoft.Authorization/roleDefinitions/${guid}?api-version=2022-04-01").properties.roleName } catch { 'a custom role' } }
    $azure.roles[$guid]
}
# Turns names and resource IDs into resource IDs. A name that fits two resources is left alone
function Find-Resource([string] $Kind, [string[]] $Refs, [string] $ResourceType) {
    $names = @($Refs | Where-Object { $_ -notlike '/*' -and $_ -match '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' })
    $found = @{}; $missed = @()
    for ($i = 0; $i -lt $names.Count; $i += 100) {
        $set  = ($names[$i..([Math]::Min($i + 99, $names.Count - 1))] | ForEach-Object { "'$_'" }) -join ', '
        $only = if ($ResourceType) { "type =~ '$ResourceType'" } else { "isnotempty(tostring(properties.publicNetworkAccess))" }
        try { $rows = @(Search-Azure "resources | where $only | where name in~ ($set) | project id, name") }
        catch { $missed += $names[$i..([Math]::Min($i + 99, $names.Count - 1))]; $why = Get-Reason $_; continue }   # one failed search must not stop the rest of the list
        foreach ($row in $rows) { $found[$row.name.ToLower()] = @($found[$row.name.ToLower()]) + $row.id | Where-Object { $_ } }
    }
    foreach ($ref in $Refs) {
        if ($ref -like '/*') { $ref; continue }
        if ($ref -in $missed) { Write-Step $Kind $ref 'look it up' "FAILED: the search didn't work, so nothing was done to it: $why"; continue }
        $hits = @($found[$ref.ToLower()] | Where-Object { $_ })
        if ($hits.Count -eq 1) { $hits[0] }
        elseif ($hits.Count) { Write-Step $Kind $ref 'look it up' "FAILED: $($hits.Count) resources have this name. Use the resource ID" }
        else { Write-Step $Kind $ref 'look it up' 'FAILED: not found in the subscriptions this account can see' }
    }
}

# ---------- read the list ----------
function Get-Kind([string] $Text) {
    switch -Regex (($Text -replace '[^A-Za-z/.]').ToLower()) {
        'microsoft\.keyvault/vaults$|^(key)?vaults?$'                               { return 'vault' }
        'microsoft\.storage/storageaccounts$|^storage(accounts?)?$'                 { return 'storage' }
        'microsoft\.compute/virtualmachines$|^(vms?|virtualmachines?|machines?)$'   { return 'vm' }
        'microsoft\.web/sites$|^(webapps?|functionapps?|appservices?|sites?)$'      { return 'webapp' }
        'managedidentit|userassignedidentit|^(mi|identity|identities)$'             { return 'identity' }
        '^(microsoft\.graph\.serviceprincipal|apps?|applications?|enterpriseapp(lication)?s?|serviceprincipals?|spn?s?|appregistrations?)$' { return 'app' }
        '^(microsoft\.graph\.user|users?|guests?|members?|accounts?|people|person)$' { return 'user' }
        '^(other|others|resource|resources|microsoft\.[a-z]+/[a-z/]+)$'             { return 'other' }
    }
    ''
}
$UPN = '^[^\s@,;"<>/\\]+@[^\s@,;"<>/\\]+\.[^\s@,;"<>/\\]+$'
$ARM = '^/subscriptions/[0-9a-fA-F-]{36}/resourceGroups/[\w.()-]+/providers/[A-Za-z]+(\.[A-Za-z]+)+(/[\w.()-]+/[\w.()-]+)+$'
$columns = @{
    user     = 'userprincipalname', 'upn', 'objectid', 'id', 'principalid', 'userid', 'signinname', 'username', 'user', 'email', 'mail', 'emailaddress', 'name'
    app      = 'appid', 'applicationid', 'applicationclientid', 'clientid', 'objectid', 'id', 'principalid', 'serviceprincipalid', 'app'
    identity = 'principalid', 'objectid', 'id', 'resourceid', 'clientid', 'appid'
    azure    = 'resourceid', 'id', 'resource', 'name', 'resourcename'
}
$whole = @{   # the ID of the thing itself, and not of something inside it
    vault = '/providers/Microsoft\.KeyVault/vaults/[^/]+$'; storage = '/providers/Microsoft\.Storage/storageAccounts/[^/]+$'
    vm = '/providers/Microsoft\.Compute/virtualMachines/[^/]+$'; webapp = '/providers/Microsoft\.Web/sites/[^/]+$'
}
$file  = (Resolve-Path -LiteralPath $Path).ProviderPath
$text  = @(Get-Content -LiteralPath $file)
$first = "$(@($text | Where-Object { $_.Trim() -and $_ -notlike '#TYPE *' })[0])"
$split = if ($first -match "`t") { "`t" } elseif ($first -match ';' -and $first -notmatch ',') { ';' } else { ',' }
$wide  = 1; $n = 1; $open = $false   # the widest row counts, also when a quoted cell runs over several lines
foreach ($t in $text) {
    $n += $t.Split($split).Count - 1
    if ($t.Split('"').Count % 2 -eq 0) { $open = -not $open }
    if (-not $open) { $wide = [Math]::Max($wide, $n); $n = 1 }
}
$wide  = [Math]::Max($wide, $n)
$rows  = @(Import-Csv -LiteralPath $file -Delimiter $split -Header @(1..$wide | ForEach-Object { "c$_" }) | Where-Object { @($_.PSObject.Properties | Where-Object { "$($_.Value)".Trim() }).Count -and "$($_.c1)" -notlike '#TYPE *' })
$cells = @($rows | Select-Object -First 1 | ForEach-Object { $_.PSObject.Properties } | ForEach-Object { "$($_.Value)".Trim() })
$known = @('type', 'kind', 'resourcetype', 'objecttype', 'usertype') + @($columns.Values | ForEach-Object { $_ })
$bare  = @($cells | Where-Object { $_ -match $GUID -or $_ -match $UPN -or $_ -match $ARM }).Count -gt 0 -or   # no line with column names
         @($cells | Where-Object { ($_ -replace '[^A-Za-z0-9]') -in $known }).Count -eq 0
$keys  = @($cells | ForEach-Object { ($_ -replace '[^A-Za-z0-9]').ToLower() })
$List  = @{}
$line  = if ($bare) { 0 } else { 1 }
foreach ($row in @($rows | Select-Object -Skip $line)) {
    $line++
    $cell = [ordered]@{}; $at = 0
    foreach ($p in $row.PSObject.Properties) { $key = if (-not $bare -and $keys[$at]) { $keys[$at] } else { $p.Name }; $at++; if ("$($p.Value)".Trim() -and -not $cell.Contains($key)) { $cell[$key] = "$($p.Value)".Trim() } }
    if (-not $cell.Count) { continue }
    $kind = ''
    foreach ($name in 'type', 'kind', 'resourcetype', 'objecttype', 'usertype') { if (-not $kind -and $cell.Contains($name)) { $kind = Get-Kind $cell[$name] } }
    if ($bare -and -not $kind) { foreach ($v in $cell.Values) { if (-not $kind) { $kind = Get-Kind $v } } }
    $id = @($cell.Values | Where-Object { $_ -match $ARM })[0]
    if ($id -and $kind -in '', 'other') { $parts = $id.Split('/'); $kind = Get-Kind "$($parts[6])/$($parts[7])" }
    $said = if (-not $bare -and -not $kind) { @('type', 'kind', 'resourcetype', 'objecttype', 'usertype' | Where-Object { $cell.Contains($_) } | ForEach-Object { $cell[$_] })[0] }
    if ($said -and -not $Type) { Write-Step 'list' "line $line" 'read it' "FAILED: '$said' is not a type this script knows. Use user, app, identity, vault, storage, vm, webapp or other"; continue }
    if ($said) { $kind = $Type }
    # with column names, only a column that is about the user counts. Somebody named as an owner or a creator is not on the list
    if (-not $kind -and @($(if ($bare) { $cell.Values } else { $columns.user | Where-Object { $cell.Contains($_) } | ForEach-Object { $cell[$_] } }) | Where-Object { $_ -match $UPN }).Count) { $kind = 'user' }
    if (-not $kind -and ($cell.Contains('appid') -or $cell.Contains('applicationclientid'))) { $kind = 'app' }
    if (-not $kind) { $kind = $Type }
    if (-not $kind) { Write-Step 'list' "line $line" 'read it' "FAILED: can't tell what this is. Add a Type column, or run it with -Type"; continue }
    $inner = @(if ($whole[$kind]) { $cell.Values | Where-Object { $_ -match $ARM -and $_ -notmatch $whole[$kind] } })   # such as a secret in a vault
    $right = @($cell.Values | Where-Object { $_ -match $ARM -and $_ -notin $inner })
    if ($inner -and ($bare -or -not $right.Count)) { foreach ($v in $inner) { Write-Step 'list' "line $line" 'read it' "FAILED: this is not the ID of a $kind itself, but of something else or of a part of it: $v" } }
    if ($inner -and -not $right.Count) { continue }
    $order = if ($columns[$kind]) { $columns[$kind] } else { $columns.azure }
    if ($bare) {   # without column names, one line can hold several people, IDs or resources
        foreach ($shape in $UPN, $ARM, $GUID) {
            $many = @($cell.Values | Where-Object { $_ -match $shape -and $_ -notin $inner })
            if ($shape -eq $GUID -and @($cell.Values | Where-Object { $_ -match $UPN }).Count) { break }
            if ($many.Count -gt 1) { foreach ($ref in $many) { if (@($List[$kind]) -notcontains $ref) { $List[$kind] = @($List[$kind] | Where-Object { $_ }) + $ref } }; break }
        }
        if ($many.Count -gt 1) { continue }
    }
    $good  = { param($v) if ($kind -eq 'user') { $v -match $GUID -or $v -match $UPN } elseif ($kind -eq 'app') { $v -match $GUID } elseif ($kind -eq 'identity') { $v -match $GUID -or $v -match $ARM } else { $v -match $ARM } }
    $ref   = @(@($order | Where-Object { $cell.Contains($_) } | ForEach-Object { $cell[$_] }) + $(if ($bare -or $kind -ne 'user') { @($cell.Values) }) | Where-Object { $_ -notin $inner -and (& $good $_) })[0]
    if (-not $ref -and $kind -notin 'user', 'app', 'identity') {
        $ref = @(@('name', 'resourcename', 'resource', 'id' | Where-Object { $cell.Contains($_) } | ForEach-Object { $cell[$_] }) + $(if ($bare -or $cell.Count -eq 1) { @($cell.Values) }) | Where-Object { $_ -match '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' -and -not ($bare -and (Get-Kind $_)) })[0]
    }
    if (-not $ref) { Write-Step 'list' "line $line" 'read it' "FAILED: no usable ID for this $kind"; continue }
    if (@($List[$kind]) -notcontains $ref) { $List[$kind] = @($List[$kind] | Where-Object { $_ }) + $ref }
}

# ---------- sign in ----------
$count = 0
foreach ($kind in @($List.Keys)) { $count += @($List[$kind]).Count }
if (-not $count) { throw 'There is nothing in the list.' }
foreach ($x in @($Keep) + @($Own) | Where-Object { $_ -and $_ -notmatch $GUID }) { throw "'$x' in `$Keep or `$Own is not an object ID, so it would protect nobody. Nothing was changed." }
Write-Host ("{0} in the list. {1}" -f $count, $(if ($Run) { 'MAKING CHANGES' } else { 'Practice run: nothing will change' })) -ForegroundColor $(if ($Run) { 'Red' } else { 'Yellow' })
if (-not @($Keep | Where-Object { $_ }).Count) { Write-Host 'No emergency accounts are set, so this script would cut them off too if the list names them. Put their object IDs in $Keep.' -ForegroundColor Red }
if (-not $Tenant) { Write-Host 'No tenant is set, so this script works in whichever tenant you are signed in to. Put its ID in $Tenant.' -ForegroundColor Red }
$scopes = @()
if ($List.user) { $scopes += 'User.Read.All', 'User.EnableDisableAccount.All', 'User.RevokeSessions.All' }
if ($List.user -and $Do.user -contains 'devices') { $scopes += 'Directory.AccessAsUser.All' }
if ($List.user -and $Do.user -contains 'password') { $scopes += 'User-PasswordProfile.ReadWrite.All' }
if ($List.app) { $scopes += 'Application.ReadWrite.All' }
if ($List.identity) { $scopes += 'Application.Read.All' }
if ($List.identity -and $Do.identity -contains 'permissions') { $scopes += 'AppRoleAssignment.ReadWrite.All' }
$inAzure = @($List.Keys | Where-Object { $_ -in 'vault', 'storage', 'vm', 'webapp', 'other' -and $List[$_] }).Count -gt 0
$inRoles = @($List.Keys | Where-Object { $List[$_] -and ($Do[$_] -contains 'roles') }).Count -gt 0
if ($inRoles) { $scopes += 'Directory.Read.All' }
if ($scopes) { Open-Graph (@('User.Read') + $scopes | Select-Object -Unique); Write-Host "Microsoft Graph: tenant $((Get-MgContext).TenantId)" }
if ($inAzure -or $inRoles -or @($List.identity | Where-Object { $_ -like '/*' }).Count) { Open-Azure; Write-Host "Azure: tenant $((Get-AzContext).Tenant.Id)" }
$Keep += $Own
if ($scopes) { $Keep += (Get-MgContext).ClientId }   # the app that the sign-in goes through, which can be one of your own
if ($scopes -and -not $Own) {   # never cut off the account that is doing the work
    try {
        $me = Get-MgContext
        if ($me.AuthType -eq 'AppOnly') { $Keep += (Invoke-Api graph GET "/v1.0/servicePrincipals(appId='$($me.ClientId)')?`$select=id").id }
        else { $Keep += (Invoke-Api graph GET '/v1.0/me?$select=id').id }
        $who = if ($inRoles) { (Get-AzContext).Account }   # Azure can be signed in as somebody else
        if ($who -and $who.Id -notin $me.Account, $me.ClientId) {
            $Keep += (Invoke-Api graph GET $(if ($who.Type -eq 'User') { "/v1.0/users/$([uri]::EscapeDataString($who.Id))?`$select=id" } else { "/v1.0/servicePrincipals(appId='$($who.Id)')?`$select=id" })).id
        }
    } catch {
        $why = "Couldn't look up the account you run this with, so the script could cut it off halfway. Put its object ID in `$Own at the top. If Microsoft Graph and Azure are signed in as two accounts, put in both. $(Get-Reason $_)"
        if ($Run) { throw "$why Nothing was changed." } else { Write-Host $why -ForegroundColor Magenta }
    }
}
$Keep = @($Keep | Where-Object { $_ })
$strip = [ordered]@{}   # object ID and name of everything that loses its Azure roles
$hosted = @{}           # the identities of machines and web apps among them
$met   = @{}            # what was already handled, for a list that names the same thing in two ways

# ---------- users ----------
foreach ($ref in $List.user) {
    $fields = '$select=id,userPrincipalName,accountEnabled,userType,onPremisesSyncEnabled,onPremisesSecurityIdentifier,onPremisesDomainName'
    $user = $null
    try { $user = Invoke-Api graph GET "/v1.0/users/$([uri]::EscapeDataString($ref))?$fields" }
    catch { if (-not (Test-Gone $_)) { Write-Step 'user' $ref 'look it up' "FAILED: $(Get-Reason $_)"; continue } }
    if (-not $user -and $ref -like '*@*') {   # not a sign-in name, so perhaps an email address
        try { $user = @(Get-All graph "/v1.0/users?`$filter=$([uri]::EscapeDataString("mail eq '$($ref -replace "'", "''")'"))&$fields") } catch { }
        if (@($user).Count -ne 1) { $user = $null } else { $user = $user[0] }
    }
    if (-not $user) { Write-Step 'user' $ref 'look it up' 'FAILED: not found'; continue }
    $name = $user.userPrincipalName
    if ($met[$user.id]) { continue } else { $met[$user.id] = $true }
    if ($user.id -in $Keep) { Write-Step 'user' $name 'everything' 'skipped: this is your own account, or one you must keep'; continue }
    $at = "/v1.0/users/$($user.id)"
    if ($Do.user -contains 'disable') {
        if ($user.accountEnabled) { Invoke-Cut 'user' $name 'disable the account' graph PATCH $at @{ accountEnabled = $false } @{ method = 'PATCH'; uri = $at; body = @{ accountEnabled = $true } } }
        else { Write-Step 'user' $name 'disable the account' 'already off' }
    }
    if ($Do.user -contains 'onprem' -and $user.onPremisesSyncEnabled) {   # needs the ActiveDirectory module, on a computer in the domain
        $ad = @{ Identity = $user.onPremisesSecurityIdentifier; Server = $user.onPremisesDomainName }
        $job = "disable it in $($ad.Server) too"; $mark = $null
        try {
            if (-not (Get-Command Disable-ADAccount -ErrorAction SilentlyContinue)) { throw 'The ActiveDirectory module is missing. Run this on a computer in the domain that has it.' }
            if (-not (Get-ADUser @ad).Enabled) { Write-Step 'user' $name $job 'already off' }
            elseif (-not $Run) { Write-Step 'user' $name $job 'would do this' }
            else {
                $mark = Save-Undo @{ target = "user $name"; action = $job; plane = 'hand'; note = "Enable-ADAccount -Identity $($ad.Identity) -Server $($ad.Server)" }
                Disable-ADAccount @ad
                Write-Step 'user' $name $job 'done'
            }
        } catch { Skip-Undo $mark; Write-Step 'user' $name $job "FAILED: $(Get-Reason $_)" }
        $job = "reset its password in $($ad.Server) twice"
        if (-not $Run) { Write-Step 'user' $name $job 'would do this' }
        else {
            try {
                1..2 | ForEach-Object { Set-ADAccountPassword @ad -Reset -NewPassword (ConvertTo-SecureString ([guid]::NewGuid().Guid + 'aA1!') -AsPlainText -Force) }
                Write-Step 'user' $name $job 'done'
            } catch { Write-Step 'user' $name $job "FAILED: $(Get-Reason $_)" }
        }
    }
    elseif ($user.onPremisesSyncEnabled) { Write-Step 'user' $name 'Active Directory' 'LEFT: this account is synced. Disable it in Active Directory too, or the next sync can turn it back on' }
    if ($Do.user -contains 'revoke') {
        if ($user.userType -eq 'Guest') { Write-Step 'user' $name 'end its sessions' 'LEFT: this does nothing for a guest, who signs in at home. Tell their organization' }
        else { Invoke-Cut 'user' $name 'end its sessions' graph POST "$at/revokeSignInSessions" }
    }
    if ($Do.user -contains 'password') {
        if ($user.onPremisesSyncEnabled -or $user.userType -eq 'Guest') { Write-Step 'user' $name 'reset the password' 'LEFT: the password lives somewhere else, in Active Directory or in another tenant' }
        else { Invoke-Cut 'user' $name 'set a random password' graph PATCH $at @{ passwordProfile = @{ password = [guid]::NewGuid().Guid + 'aA1!'; forceChangePasswordNextSignIn = $true } } }
    }
    if ($Do.user -contains 'devices') {
        try {
            foreach ($device in @(Get-All graph "$at/registeredDevices") | Where-Object { $_.accountEnabled }) {
                Invoke-Cut 'user' $name "disable the device $($device.displayName)" graph PATCH "/v1.0/devices/$($device.id)" @{ accountEnabled = $false } @{ method = 'PATCH'; uri = "/v1.0/devices/$($device.id)"; body = @{ accountEnabled = $true } }
            }
        } catch { Write-Step 'user' $name 'read its devices' "FAILED: $(Get-Reason $_)" }
    }
    if ($Do.user -contains 'roles') { $strip[$user.id] = $name }
}

# ---------- apps and managed identities ----------
$microsoft = 'f8cdef31-a31e-4b4a-93e4-5f571e91255a', '72f988bf-86f1-41af-91ab-2d7cd011db47'
function Find-App([string] $Ref) {   # takes an application ID, or the object ID of the enterprise app or of the registration
    $fields = '$select=id,appId,displayName,accountEnabled,servicePrincipalType,appOwnerOrganizationId,passwordCredentials,keyCredentials'
    try { return Invoke-Api graph GET "/v1.0/servicePrincipals(appId='$Ref')?$fields" } catch { if (-not (Test-Gone $_)) { throw } }
    try { return Invoke-Api graph GET "/v1.0/servicePrincipals/${Ref}?$fields" } catch { if (-not (Test-Gone $_)) { throw } }
    try { $appId = (Invoke-Api graph GET "/v1.0/applications/${Ref}?`$select=appId").appId } catch { if (Test-Gone $_) { return } else { throw } }
    try { Invoke-Api graph GET "/v1.0/servicePrincipals(appId='$appId')?$fields" } catch { if (-not (Test-Gone $_)) { throw } }
}
foreach ($ref in $List.app) {
    try { $sp = Find-App $ref } catch { Write-Step 'app' $ref 'look it up' "FAILED: $(Get-Reason $_)"; continue }
    if (-not $sp) { Write-Step 'app' $ref 'look it up' 'FAILED: no app with this ID in the tenant'; continue }
    $name = "$($sp.displayName) ($($sp.appId))"
    if ($met[$sp.id]) { continue } else { $met[$sp.id] = $true }
    if ($sp.id -in $Keep -or $sp.appId -in $Keep) { Write-Step 'app' $name 'everything' 'skipped: this is the app you run this with, or one you must keep'; continue }
    if ($sp.appOwnerOrganizationId -in $microsoft) { Write-Step 'app' $name 'everything' 'skipped: Microsoft owns this app, and turning it off can break the tenant'; continue }
    if ($sp.servicePrincipalType -eq 'ManagedIdentity') { Write-Step 'app' $name 'everything' 'skipped: this is a managed identity, which nobody can disable. List it as an identity'; continue }
    $at = "/v1.0/servicePrincipals/$($sp.id)"
    if ($Do.app -contains 'disable') {
        if ($sp.accountEnabled) { Invoke-Cut 'app' $name 'disable it' graph PATCH $at @{ accountEnabled = $false } @{ method = 'PATCH'; uri = $at; body = @{ accountEnabled = $true } } }
        else { Write-Step 'app' $name 'disable it' 'already off' }
    }
    $app = $null
    if ($Do.app -contains 'owners' -or $Do.app -contains 'credentials') {
        try { $app = @(Get-All graph "/v1.0/applications?`$filter=$([uri]::EscapeDataString("appId eq '$($sp.appId)'"))&`$select=id,passwordCredentials,keyCredentials")[0] }
        catch { Write-Step 'app' $name 'read its registration' "FAILED: $(Get-Reason $_)" }
    }
    if ($Do.app -contains 'owners') {
        foreach ($base in @($(if ($app) { "/v1.0/applications/$($app.id)" }), $at) | Where-Object { $_ }) {
            try {
                foreach ($owner in @(Get-All graph "$base/owners?`$select=id")) {
                    if ($owner.id -in $Keep) { continue }
                    Invoke-Cut 'app' $name "remove the owner $($owner.id)" graph DELETE "$base/owners/$($owner.id)/`$ref" $null @{ method = 'POST'; uri = "$base/owners/`$ref"; body = @{ '@odata.id' = "https://graph.microsoft.com/v1.0/directoryObjects/$($owner.id)" } }
                }
            } catch { Write-Step 'app' $name 'read its owners' "FAILED: $(Get-Reason $_)" }
        }
    }
    if ($Do.app -contains 'credentials') {
        if (-not $app) { Write-Step 'app' $name 'delete its credentials' 'LEFT: it is registered in another tenant. Its owner has to delete those' }
        foreach ($side in @(@{ base = $(if ($app) { "/v1.0/applications/$($app.id)" }); from = $app }, @{ base = $at; from = $sp }) | Where-Object { $_.base }) {
            foreach ($secret in @($side.from.passwordCredentials | Where-Object { $_ })) { Invoke-Cut 'app' $name "delete the secret $($secret.keyId)" graph POST "$($side.base)/removePassword" @{ keyId = $secret.keyId } }
            if (@($side.from.keyCredentials | Where-Object { $_ }).Count) { Invoke-Cut 'app' $name "delete $(@($side.from.keyCredentials).Count) certificates" graph PATCH $side.base @{ keyCredentials = @() } }
        }
        if ($app) {
            try { foreach ($trust in @(Get-All graph "/v1.0/applications/$($app.id)/federatedIdentityCredentials")) { Invoke-Cut 'app' $name "delete the trust $($trust.name)" graph DELETE "/v1.0/applications/$($app.id)/federatedIdentityCredentials/$($trust.id)" } }
            catch { Write-Step 'app' $name 'read its federated credentials' "FAILED: $(Get-Reason $_)" }
        }
    }
    if ($Do.app -contains 'roles') { $strip[$sp.id] = $name }
}

foreach ($ref in $List.identity) {
    try {
        $id = if ($ref -like '/*') { (Invoke-Api arm GET "${ref}?api-version=2023-01-31").properties.principalId } else { $ref }
        $sp = Find-App $id
    } catch { Write-Step 'identity' $ref 'look it up' "FAILED: $(Get-Reason $_)"; continue }
    if (-not $sp) { Write-Step 'identity' $ref 'look it up' 'FAILED: no identity with this ID in the tenant'; continue }
    if ($met["identity $($sp.id)"]) { continue } else { $met["identity $($sp.id)"] = $true }
    if ($sp.servicePrincipalType -ne 'ManagedIdentity') { Write-Step 'identity' $sp.displayName 'everything' 'skipped: this is an app and not a managed identity. List it as an app'; continue }
    if ($sp.id -in $Keep -or $sp.appId -in $Keep) { Write-Step 'identity' $sp.displayName 'everything' 'skipped: you must keep this one'; continue }
    if ($Do.identity -contains 'permissions') {
        $at = "/v1.0/servicePrincipals/$($sp.id)/appRoleAssignments"
        try {
            foreach ($grant in @(Get-All graph $at)) {
                Invoke-Cut 'identity' $sp.displayName "remove a permission on $($grant.resourceDisplayName)" graph DELETE "$at/$($grant.id)" $null @{ method = 'POST'; uri = $at; body = @{ principalId = $grant.principalId; resourceId = $grant.resourceId; appRoleId = $grant.appRoleId } }
            }
        } catch { Write-Step 'identity' $sp.displayName 'read its permissions' "FAILED: $(Get-Reason $_)" }
    }
    if ($Do.identity -contains 'roles') { $strip[$sp.id] = $sp.displayName }
}

# ---------- machines and web apps ----------
function Add-Identity($Resource, [string] $Name) {   # their managed identities lose their roles further down
    $ids = @($Resource.identity.principalId) + @(if ($Resource.identity.userAssignedIdentities) { $Resource.identity.userAssignedIdentities.PSObject.Properties | ForEach-Object { $_.Value.principalId } })
    foreach ($id in $ids | Where-Object { $_ }) { $strip[$id] = "the identity of $Name"; $hosted[$id] = $true }
}
foreach ($id in @(if ($List.vm) { Find-Resource 'vm' $List.vm 'microsoft.compute/virtualmachines' })) {
    $name = $id.Split('/')[-1]
    try { $vm = Invoke-Api arm GET "${id}?api-version=2024-07-01" } catch { Write-Step 'vm' $name 'look it up' "FAILED: $(Get-Reason $_)"; continue }
    if ($Do.vm -contains 'isolate') {
        $wall = "$(($id.Split('/')[0..4]) -join '/')/providers/Microsoft.Network/networkSecurityGroups/ir-isolate-$name"
        $rules = @(foreach ($way in 'Inbound', 'Outbound') { @{ name = "ir-deny-$($way.ToLower())"; properties = @{ priority = 200; direction = $way; access = 'Deny'; protocol = '*'; sourceAddressPrefix = '*'; sourcePortRange = '*'; destinationAddressPrefix = '*'; destinationPortRange = '*' } } })
        $cards = @($vm.properties.networkProfile.networkInterfaces | Where-Object { $_ })
        try {
            $open = @(foreach ($card in $cards) { $nic = Invoke-Api arm GET "$($card.id)?api-version=2024-05-01"; if ("$($nic.properties.networkSecurityGroup.id)" -notlike '*/ir-isolate-*') { $nic } })
            if (-not $cards.Count) { Write-Step 'vm' $name 'cut it off the network' 'FAILED: no network card found, so it was not cut off' }
            elseif (-not $open.Count) { Write-Step 'vm' $name 'cut it off the network' 'already cut off' }
            else {
                Invoke-Cut 'vm' $name 'make a rule set that denies all traffic' arm PUT "${wall}?api-version=2024-05-01" @{ location = $vm.location; properties = @{ securityRules = $rules } }
                if ($Run) { for ($try = 0; $try -lt 30; $try++) { if ((Invoke-Api arm GET "${wall}?api-version=2024-05-01").properties.provisioningState -eq 'Succeeded') { break }; Start-Sleep -Seconds 2 } }
                foreach ($nic in $open) {
                    $at   = "$($nic.id)?api-version=2024-05-01"
                    $body = @{ location = $nic.location; properties = $nic.properties }
                    if ($nic.tags) { $body.tags = $nic.tags }
                    $before = ConvertTo-Json -InputObject $body -Depth 30 | ConvertFrom-Json
                    $nic.properties | Add-Member -NotePropertyName networkSecurityGroup -NotePropertyValue @{ id = $wall } -Force
                    Invoke-Cut 'vm' $name "put the network card $($nic.name) behind it" arm PUT $at $body @{ method = 'PUT'; uri = $at; body = $before }
                }
            }
        } catch { Write-Step 'vm' $name 'cut it off the network' "FAILED: $(Get-Reason $_)" }
    }
    if ($Do.vm -contains 'stop') {
        try {
            $state = "$((Invoke-Api arm GET "$id/instanceView?api-version=2024-07-01").statuses.code)"
            if ($state -match 'deallocated') { Write-Step 'vm' $name 'stop it' 'already off' }
            elseif ($state -notmatch 'PowerState/(running|starting)') { Invoke-Cut 'vm' $name 'release it (it was not running, so the undo will not start it)' arm POST "$id/deallocate?api-version=2024-07-01" }
            else { Invoke-Cut 'vm' $name 'stop it' arm POST "$id/deallocate?api-version=2024-07-01" $null @{ method = 'POST'; uri = "$id/start?api-version=2024-07-01" } }
        } catch { Write-Step 'vm' $name 'stop it' "FAILED: $(Get-Reason $_)" }
    }
    if ($Do.vm -contains 'roles') { Add-Identity $vm $name }
}

foreach ($id in @(if ($List.webapp) { Find-Resource 'webapp' $List.webapp 'microsoft.web/sites' })) {
    $name = $id.Split('/')[-1]
    try { $sites = @(Invoke-Api arm GET "${id}?api-version=2023-12-01") + @(Get-All arm "$id/slots?api-version=2023-12-01") } catch { Write-Step 'webapp' $name 'look it up' "FAILED: $(Get-Reason $_)"; continue }
    foreach ($site in $sites) {
        $at = $site.id
        if ($Do.webapp -contains 'stop') {
            if ($site.properties.state -eq 'Stopped') { Write-Step 'webapp' $site.name 'stop it' 'already off' }
            else { Invoke-Cut 'webapp' $site.name 'stop it' arm POST "$at/stop?api-version=2023-12-01" $null @{ method = 'POST'; uri = "$at/start?api-version=2023-12-01" } }
        }
        if ($Do.webapp -contains 'passwords') {
            foreach ($door in 'scm', 'ftp') {
                $switch = "$at/basicPublishingCredentialsPolicies/${door}?api-version=2023-12-01"
                try { $on = (Invoke-Api arm GET $switch).properties.allow } catch { $on = $null }
                if ($null -eq $on) { Invoke-Cut 'webapp' $site.name "refuse publishing passwords for $door (couldn't read what it was, so there is no undo)" arm PUT $switch @{ properties = @{ allow = $false } } }
                elseif ($on) { Invoke-Cut 'webapp' $site.name "refuse publishing passwords for $door" arm PUT $switch @{ properties = @{ allow = $false } } @{ method = 'PUT'; uri = $switch; body = @{ properties = @{ allow = $true } } } }
                else { Write-Step 'webapp' $site.name "refuse publishing passwords for $door" 'already refused' }
            }
            Invoke-Cut 'webapp' $site.name 'replace the publishing password' arm POST "$at/newpassword?api-version=2023-12-01"
        }
        if ($Do.webapp -contains 'roles') { Add-Identity $site $site.name }
    }
}

# ---------- Azure roles, and the access lists of vaults ----------
foreach ($id in @($strip.Keys)) { if ($id -in $Keep) { Write-Step 'roles' $strip[$id] 'everything' 'skipped: you must keep this one'; $strip.Remove($id) } }
$ids = @($strip.Keys | Where-Object { $_ -match $GUID })
# One search. If it fails, the log names everyone it was for, and the rest goes on
function Search-For([string[]] $Who, [string] $What, [string] $Query) {
    try { return Search-Azure $Query } catch { Write-Step 'roles' (($Who | Select-Object -Unique | ForEach-Object { $strip[$_] }) -join ', ') $What "FAILED: $(Get-Reason $_)" }
}
$ofRoles  = "authorizationresources | where type =~ 'microsoft.authorization/roleassignments' | where tostring(properties.principalId) in~ ({0}) | project id, properties"
$ofVaults = "resources | where type =~ 'microsoft.keyvault/vaults' | mv-expand policy = properties.accessPolicies limit 2000 | where tostring(policy.objectId) in~ ({0}) | project id, name, policy"
for ($i = 0; $i -lt $ids.Count; $i += 100) {
    $part = $ids[$i..([Math]::Min($i + 99, $ids.Count - 1))]
    $set = ($part | ForEach-Object { "'$_'" }) -join ', '
    $seen = @{}
    foreach ($row in @(Search-For $part 'find their Azure roles' ($ofRoles -f $set))) {
        if ($seen[$row.id]) { continue }
        $seen[$row.id] = $true
        $p  = $row.properties
        $at = "$($row.id)?api-version=2022-04-01"
        $what = "remove the role $(Get-RoleName $p.roleDefinitionId) on $($p.scope)"
        try { Invoke-Api arm GET $at | Out-Null } catch { if (Test-Gone $_) { continue } }   # the search can be minutes behind
        $back = @{ roleDefinitionId = $p.roleDefinitionId; principalId = $p.principalId; principalType = $p.principalType }
        if ($p.description) { $back.description = $p.description }
        if ($p.delegatedManagedIdentityResourceId) { $back.delegatedManagedIdentityResourceId = $p.delegatedManagedIdentityResourceId }
        if ($p.condition) { $back.condition = $p.condition; $back.conditionVersion = $p.conditionVersion }
        Invoke-Cut 'roles' $strip["$($p.principalId)"] $what arm DELETE $at $null @{ method = 'PUT'; uri = $at; body = @{ properties = $back } }
    }
    foreach ($row in @(Search-For $part 'find them on the access lists of vaults' ($ofVaults -f $set))) {
        $body = @{ properties = @{ accessPolicies = @($row.policy) } }
        Invoke-Cut 'roles' $strip["$($row.policy.objectId)"] "take it off the access list of the vault $($row.name)" arm PUT "$($row.id)/accessPolicies/remove?api-version=2023-07-01" $body @{ method = 'PUT'; uri = "$($row.id)/accessPolicies/add?api-version=2023-07-01"; body = $body }
    }
}
$member = @{}   # each group, and who in the list is in it. What a group gives can't be taken from one member
foreach ($id in $ids) {
    try { foreach ($g in @((Invoke-Api graph POST "/v1.0/directoryObjects/$id/getMemberGroups" @{ securityEnabledOnly = $false }).value | Where-Object { $_ })) { $member[$g] = @($member[$g] | Where-Object { $_ }) + $id } }
    catch { Write-Step 'roles' $strip[$id] 'read its groups' "FAILED: $(Get-Reason $_)" }
}
$groups = @($member.Keys)
for ($i = 0; $i -lt $groups.Count; $i += 100) {
    $part = $groups[$i..([Math]::Min($i + 99, $groups.Count - 1))]
    $set = ($part | ForEach-Object { "'$_'" }) -join ', '
    $who = @($part | ForEach-Object { $member[$_] })
    foreach ($row in @(Search-For $who 'look for roles of their groups' ($ofRoles -f $set)) | Sort-Object id -Unique) {
        $from = "$($row.properties.principalId)"
        foreach ($id in $member[$from]) { Write-Step 'roles' $strip[$id] "role $(Get-RoleName $row.properties.roleDefinitionId) on $($row.properties.scope)" "LEFT: it comes from the group $from. Remove the group's role" }
    }
    foreach ($row in @(Search-For $who 'look for their groups on the access lists of vaults' ($ofVaults -f $set))) {
        $from = "$($row.policy.objectId)"
        foreach ($id in $member[$from]) { Write-Step 'roles' $strip[$id] "access list of the vault $($row.name)" "LEFT: it comes from the group $from. Take the group off the list" }
    }
}
foreach ($id in $ids) {   # what stays: this script doesn't touch roles in Entra ID
    try {
        foreach ($role in @(Get-All graph "/v1.0/roleManagement/directory/roleAssignments?`$filter=$([uri]::EscapeDataString("principalId eq '$id'"))&`$expand=roleDefinition")) { Write-Step 'roles' $strip[$id] "Entra role $($role.roleDefinition.displayName)" 'LEFT: this script only takes Azure roles. Remove this one in Entra ID' }
    } catch { Write-Step 'roles' $strip[$id] 'read its Entra roles' "FAILED: $(Get-Reason $_)" }
    if (-not $hosted[$id] -or ($met["identity $id"] -and $Do.identity -contains 'permissions')) { continue }   # already handled above
    try {
        foreach ($grant in @(Get-All graph "/v1.0/servicePrincipals/$id/appRoleAssignments")) { Write-Step 'roles' $strip[$id] "a permission on $($grant.resourceDisplayName)" 'LEFT: list this identity itself to remove it' }
    } catch { Write-Step 'roles' $strip[$id] 'read its permissions' "FAILED: $(Get-Reason $_)" }
}

# ---------- key vaults ----------
foreach ($id in @(if ($List.vault) { Find-Resource 'vault' $List.vault 'microsoft.keyvault/vaults' })) {
    $name = $id.Split('/')[-1]; $at = "${id}?api-version=2023-07-01"
    try { $p = (Invoke-Api arm GET $at).properties } catch { Write-Step 'vault' $name 'look it up' "FAILED: $(Get-Reason $_)"; continue }
    if ($Do.vault -contains 'close') {
        if ($p.publicNetworkAccess -eq 'Disabled' -and $p.networkAcls.bypass -eq 'None') { Write-Step 'vault' $name 'close it to the internet' 'already closed'; continue }
        $ip  = @($p.networkAcls.ipRules | Where-Object { $_ }); $net = @($p.networkAcls.virtualNetworkRules | Where-Object { $_ })
        $was = @{ publicNetworkAccess = $(if ($p.publicNetworkAccess) { $p.publicNetworkAccess } else { 'Enabled' }); enabledForTemplateDeployment = [bool]$p.enabledForTemplateDeployment
                  networkAcls = @{ bypass = $(if ($p.networkAcls.bypass) { $p.networkAcls.bypass } else { 'AzureServices' }); defaultAction = $(if ($p.networkAcls.defaultAction) { $p.networkAcls.defaultAction } else { 'Allow' }); ipRules = $ip; virtualNetworkRules = $net } }
        Invoke-Cut 'vault' $name 'close it to the internet' arm PATCH $at @{ properties = @{ publicNetworkAccess = 'Disabled'; enabledForTemplateDeployment = $false; networkAcls = @{ bypass = 'None'; defaultAction = 'Deny'; ipRules = $ip; virtualNetworkRules = $net } } } @{ method = 'PATCH'; uri = $at; body = @{ properties = $was } }
    }
}

# ---------- storage accounts ----------
foreach ($id in @(if ($List.storage) { Find-Resource 'storage' $List.storage 'microsoft.storage/storageaccounts' })) {
    $name = $id.Split('/')[-1]; $at = "${id}?api-version=2023-05-01"
    try { $p = (Invoke-Api arm GET $at).properties } catch { Write-Step 'storage' $name 'look it up' "FAILED: $(Get-Reason $_)"; continue }
    if ($Do.storage -contains 'close') {
        $let = @($p.networkAcls.resourceAccessRules | Where-Object { $_ })   # single resources that get in even when public access is off
        if ($p.publicNetworkAccess -eq 'Disabled' -and $p.networkAcls.bypass -eq 'None' -and -not $let.Count) { Write-Step 'storage' $name 'close it to the internet' 'already closed' }
        else {
            $ip  = @($p.networkAcls.ipRules | Where-Object { $_ }); $net = @($p.networkAcls.virtualNetworkRules | Where-Object { $_ })
            $was = @{ publicNetworkAccess = $(if ($p.publicNetworkAccess) { $p.publicNetworkAccess } else { 'Enabled' }); allowBlobPublicAccess = [bool]$p.allowBlobPublicAccess
                      networkAcls = @{ bypass = $(if ($p.networkAcls.bypass) { $p.networkAcls.bypass } else { 'AzureServices' }); defaultAction = $(if ($p.networkAcls.defaultAction) { $p.networkAcls.defaultAction } else { 'Allow' }); ipRules = $ip; virtualNetworkRules = $net; resourceAccessRules = $let } }
            Invoke-Cut 'storage' $name 'close it to the internet' arm PATCH $at @{ properties = @{ publicNetworkAccess = 'Disabled'; allowBlobPublicAccess = $false; networkAcls = @{ bypass = 'None'; defaultAction = 'Deny'; ipRules = $ip; virtualNetworkRules = $net; resourceAccessRules = @() } } } @{ method = 'PATCH'; uri = $at; body = @{ properties = $was } }
        }
    }
    if ($Do.storage -contains 'refuse') {
        if ($p.allowSharedKeyAccess -eq $false) { Write-Step 'storage' $name 'refuse its keys' 'already refused' }
        else { Invoke-Cut 'storage' $name 'refuse its keys' arm PATCH $at @{ properties = @{ allowSharedKeyAccess = $false } } @{ method = 'PATCH'; uri = $at; body = @{ properties = @{ allowSharedKeyAccess = $true } } } }
    }
    if ($Do.storage -contains 'renew') {
        foreach ($key in 'key1', 'key2') { Invoke-Cut 'storage' $name "replace $key" arm POST "$id/regenerateKey?api-version=2023-05-01" @{ keyName = $key } }
        Invoke-Cut 'storage' $name 'revoke the keys behind user delegation SAS links' arm POST "$id/revokeUserDelegationKeys?api-version=2023-05-01"
    }
}

# ---------- any other resource with a public switch ----------
$versions = @{}
foreach ($id in @(if ($List.other) { Find-Resource 'other' $List.other '' })) {
    $part = $id.Split('/'); $name = $part[-1]; $space = $part[6]
    $kind = @(for ($i = 7; $i -lt $part.Count; $i += 2) { $part[$i] }) -join '/'
    try {
        if (-not $versions[$space]) { $versions[$space] = Invoke-Api arm GET "/subscriptions/$($part[2])/providers/${space}?api-version=2021-04-01" }
        $version = @(($versions[$space].resourceTypes | Where-Object { $_.resourceType -eq $kind }).apiVersions | Where-Object { $_ -match '^\d{4}-\d\d-\d\d$' })[0]
        if (-not $version) { throw "No released API version for $space/$kind" }
        $at  = "${id}?api-version=$version"
        $was = (Invoke-Api arm GET $at).properties.publicNetworkAccess
    } catch { Write-Step 'other' $name 'look it up' "FAILED: $(Get-Reason $_)"; continue }
    if ($Do.other -contains 'close') {
        if (-not $was) { Write-Step 'other' $name 'close it to the internet' "LEFT: $space/$kind doesn't say whether it's public. Close it by hand" }
        elseif ($was -eq 'Disabled') { Write-Step 'other' $name 'close it to the internet' 'already closed' }
        else {
            Invoke-Cut 'other' $name 'close it to the internet' arm PATCH $at @{ properties = @{ publicNetworkAccess = 'Disabled' } } @{ method = 'PATCH'; uri = $at; body = @{ properties = @{ publicNetworkAccess = $was } } }
            if ($Run) { try { $now = (Invoke-Api arm GET $at).properties.publicNetworkAccess; if ($now -ne 'Disabled') { Write-Step 'other' $name 'check it' "FAILED: it still says $now. Wait a few minutes and run this again, or use the sweep in kill switch K7" } } catch { Write-Step 'other' $name 'check it' "FAILED: $(Get-Reason $_)" } }
        }
    }
}

# ---------- what happened ----------
Write-Host ''
if ($Run) { Write-Host "$($tally.change) changes made, $($tally.failed) failed, $($tally.left) left for you to do by hand." -ForegroundColor $(if ($tally.failed) { 'Red' } else { 'Green' }) }
else { Write-Host "Practice run. It would make $($tally.change) changes. $($tally.failed) problems, and $($tally.left) things to do by hand. Nothing was changed." -ForegroundColor Yellow }
Write-Host "Log:  $log"
if ($tally.unlogged) { Write-Host "The log is not complete: $($tally.unlogged) lines are missing from it. Copy this window." -ForegroundColor Magenta }
if (Test-Path -LiteralPath $undoFile) { Write-Host "Undo: $undoFile" }
if ($Run) { Write-Host 'Now do a practice run again. Everything should say "already", apart from sessions, passwords and keys. Do another one a while later: the search for Azure roles runs behind, and can miss one that was granted just now.' }
