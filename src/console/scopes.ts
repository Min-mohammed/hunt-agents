/** What the signed-in person agrees to. Reading is separate from changing, so hunting needs no dangerous rights. */
export const READ_SCOPES = ['User.Read', 'User.Read.All', 'ThreatHunting.Read.All', 'Directory.Read.All', 'Application.Read.All', 'RoleEligibilitySchedule.Read.Directory', 'Policy.Read.All'];
export const WRITE_SCOPES = [
  'User.EnableDisableAccount.All', 'User.RevokeSessions.All', 'Application.ReadWrite.All', 'AppRoleAssignment.ReadWrite.All', 'DelegatedPermissionGrant.ReadWrite.All',
  'RoleManagement.ReadWrite.Directory', 'Policy.ReadWrite.ConditionalAccess', 'Policy.ReadWrite.Authorization', 'Policy.ReadWrite.CrossTenantAccess',
];
