Remove-CATemplate -Name '<template>' -Force
Get-CATemplate | Sort-Object Name | ForEach-Object { $_.Name }      # what it still hands out
# Undo: Add-CATemplate -Name '<template>' -Force
