Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId '{{SP_ID}}' -All | Format-Table Id, ResourceDisplayName, AppRoleId, CreatedDateTime
Remove-MgServicePrincipalAppRoleAssignment -ServicePrincipalId '{{SP_ID}}' -AppRoleAssignmentId '<assignment-id>'
