$body = @{ client_id = '{{APP_ID}}'; client_secret = $env:OLD_SECRET; grant_type = 'client_credentials'; scope = 'https://management.azure.com/.default' }
try   { Invoke-RestMethod -Method Post -Uri 'https://login.microsoftonline.com/{{TENANT_ID}}/oauth2/v2.0/token' -Body $body | Out-Null; 'STILL WORKS' }
catch {
    $m = "$($_.ErrorDetails.Message)"
    if ($m -like '*"error_description"*') { ($m | ConvertFrom-Json).error_description.Split("`n")[0] }
    else { "NO ANSWER from the sign-in service. This proves nothing: $($_.Exception.Message)" }
}
