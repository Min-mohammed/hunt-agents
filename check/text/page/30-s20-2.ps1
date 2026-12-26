Export-ScheduledTask -TaskPath '<path>' -TaskName '<name>' | Set-Content '.\task.xml'
Disable-ScheduledTask -TaskPath '<path>' -TaskName '<name>'
Stop-ScheduledTask -TaskPath '<path>' -TaskName '<name>'      # disabling doesn't end a run that has started
Set-Service -Name '<service>' -StartupType Disabled
Stop-Service -Name '<service>' -Force
Disable-LocalUser -Name '<account>'
quser                                                         # an open session survives. End it with: logoff <session-id>
