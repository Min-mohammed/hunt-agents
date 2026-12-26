$tool = "$env:windir\Microsoft.NET\Framework64\v4.0.30319\aspnet_regiis.exe"
& $tool -pdf 'system.web/machineKey' '<folder of the site>'      # the folder that holds web.config
# Now run the script above with 'replace'. Then:
& $tool -pef 'system.web/machineKey' '<folder of the site>'
