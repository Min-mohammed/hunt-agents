New-MgRoleManagementDirectoryRoleEligibilityScheduleRequest -ErrorAction Stop -BodyParameter @{
    action = 'adminRemove'; principalId = '<PrincipalId>'; roleDefinitionId = '<RoleId>'; directoryScopeId = '<Scope>'; justification = 'Incident response'
}
