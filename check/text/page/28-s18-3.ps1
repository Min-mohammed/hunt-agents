Import-Module WebAdministration
$at = @{ PSPath = 'MACHINE/WEBROOT/APPHOST'; Location = '<site>/<upload folder>'; Filter = 'system.webServer/handlers' }
Set-WebConfigurationProperty @at -Name accessPolicy -Value 'Read'
# Without the next line, an uploaded web.config can allow it again
Set-WebConfiguration @at -Metadata overrideMode -Value Deny

# To undo it:
# Remove-WebConfigurationLocation -Name '<site>/<upload folder>' -PSPath 'MACHINE/WEBROOT/APPHOST'
