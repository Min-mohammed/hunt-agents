& {
$ErrorActionPreference = 'Stop'
$graph = Get-Content '.\canary\httpsgraphmicrosoftcom' -Raw
$vault = Get-Content '.\canary\httpsvaultazurenet' -Raw
function Get-Expiry($Token) {
    $part = $Token.Split('.')[1].Replace('-', '+').Replace('_', '/')
    $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($part.PadRight([math]::Ceiling($part.Length / 4) * 4, '=')))
    [DateTimeOffset]::FromUnixTimeSeconds(($json | ConvertFrom-Json).exp)
}
$seen = @{}; $ends = @{ 'Graph' = Get-Expiry $graph.Trim(); 'Key Vault' = Get-Expiry $vault.Trim() }
while ($true) {
    foreach ($t in @(
        @{ Name = 'Graph';     Uri = 'https://graph.microsoft.com/v1.0/users?$top=1'; Token = $graph.Trim() }
        @{ Name = 'Key Vault'; Uri = 'https://{{KV}}.vault.azure.net/secrets/<canary-secret>?api-version=7.4'; Token = $vault.Trim() })) {
        $code = 'none'; $why = ''; $r = $null
        try {
            $r = Invoke-WebRequest -Uri $t.Uri -Headers @{ Authorization = "Bearer $($t.Token)" } -SkipHttpErrorCheck -TimeoutSec 20 -ErrorAction Stop
            $code = [int]$r.StatusCode
            if ($code -ge 400) { $e = ("$($r.Content)" | ConvertFrom-Json).error; $why = if ($e.innererror.code) { $e.innererror.code } else { $e.code } }
        } catch { if (-not $r) { $why = $_.Exception.Message } }
        $say = if ($code -in 200, 206) { $seen[$t.Name] = $true; 'STILL ALLOWED' }
               elseif ($code -notin 401, 403) { 'check by hand' }
               elseif ($why -in 'ForbiddenByFirewall', 'ForbiddenByConnection') { 'stopped by the network, proves nothing' }
               elseif ([DateTimeOffset]::UtcNow -ge $ends[$t.Name]) { 'token expired, proves nothing' }
               elseif (-not $seen[$t.Name]) { 'refused, but never let in before: proves nothing' }
               else { 'refused' }
        '{0:HH:mm:ss}  {1,-10} {2}  {3}  {4}' -f (Get-Date).ToUniversalTime(), $t.Name, $code, $say, $why
    }
    Start-Sleep -Seconds 30
}
}
