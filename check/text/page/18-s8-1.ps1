$scope = '/subscriptions/{{SUB_ID}}'
Get-AzRoleEligibilitySchedule -Scope $scope -Filter "assignedTo('{{USER_ID}}')" |
    Select-Object RoleDefinitionDisplayName, Scope, Status, EndDateTime, Name
Get-AzRoleAssignmentSchedule -Scope $scope -Filter "assignedTo('{{USER_ID}}')" |
    Select-Object RoleDefinitionDisplayName, Scope, AssignmentType, Status, EndDateTime
