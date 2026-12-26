$scopes = @(
    'User.ReadWrite.All', 'User.EnableDisableAccount.All', 'User.RevokeSessions.All', 'Directory.AccessAsUser.All',
    'UserAuthenticationMethod.ReadWrite.All', 'Application.ReadWrite.All',
    'AppRoleAssignment.ReadWrite.All', 'DelegatedPermissionGrant.ReadWrite.All',
    'RoleManagement.ReadWrite.Directory', 'Policy.Read.All', 'Policy.ReadWrite.ConditionalAccess',
    'Policy.ReadWrite.Authorization', 'Policy.ReadWrite.CrossTenantAccess',
    'Policy.ReadWrite.ApplicationConfiguration', 'Domain.ReadWrite.All', 'Domain-InternalFederation.ReadWrite.All', 'Synchronization.ReadWrite.All', 'Organization.ReadWrite.All',
    'IdentityRiskyUser.ReadWrite.All', 'IdentityRiskyServicePrincipal.ReadWrite.All', 'AuditLog.Read.All', 'GroupMember.Read.All'
)
Connect-MgGraph -TenantId '{{TENANT_ID}}' -Scopes $scopes -NoWelcome
Get-MgContext | Select-Object Account, TenantId, AuthType
