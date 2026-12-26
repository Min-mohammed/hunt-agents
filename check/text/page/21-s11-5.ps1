& {
$ErrorActionPreference = 'Stop'
$keep  = '{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}', '{{RESPONDER_ID}}'
if ($keep | Where-Object { $_ -notmatch '^[0-9a-f-]{36}$' }) { throw 'Fill in the object IDs of the two emergency accounts and your own first. Nothing was changed.' }
$id    = (Get-MgUser -UserId '{{USER_ID}}' -Property Id -ErrorAction Stop).Id
if ($id -in $keep) { throw 'Stopped. This is an emergency or responder account, and its methods are your way in. Nothing was removed.' }
$paths = @{
    microsoftAuthenticator = 'microsoftAuthenticatorMethods'; phone = 'phoneMethods'; fido2 = 'fido2Methods'; softwareOath = 'softwareOathMethods'
    temporaryAccessPass = 'temporaryAccessPassMethods'; windowsHelloForBusiness = 'windowsHelloForBusinessMethods'; email = 'emailMethods'
    platformCredential = 'platformCredentialMethods'; external = 'externalAuthenticationMethods'
}
foreach ($m in Get-MgUserAuthenticationMethod -UserId $id -All -ErrorAction Stop) {
    $type = $m.AdditionalProperties.'@odata.type' -replace '^#microsoft\.graph\.|AuthenticationMethod$'
    if ($type -eq 'password') { continue }
    if (-not $paths[$type]) { "LEFT IN PLACE, remove it by hand: $type $($m.Id)"; continue }
    try {
        Invoke-MgGraphRequest -Method DELETE -Uri "https://graph.microsoft.com/v1.0/users/$id/authentication/$($paths[$type])/$($m.Id)" -ErrorAction Stop
        "removed $type $($m.Id)"
    } catch { "FAILED $type $($m.Id)" }
}
}
