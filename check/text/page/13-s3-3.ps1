Get-MgServicePrincipalTransitiveMemberOf -ServicePrincipalId '{{SP_ID}}' -All |
    Where-Object { $_.AdditionalProperties['@odata.type'] -eq '#microsoft.graph.group' } | ForEach-Object {
        $group = $_
        Get-MgRoleManagementDirectoryRoleAssignment -Filter "principalId eq '$($group.Id)'" -ExpandProperty roleDefinition |
            Select-Object @{ n = 'Group'; e = { $group.AdditionalProperties['displayName'] } }, @{ n = 'GroupId'; e = { $group.Id } }, DirectoryScopeId, @{ n = 'Role'; e = { $_.RoleDefinition.DisplayName } }
    }
