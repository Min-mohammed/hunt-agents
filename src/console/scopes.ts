/** What the signed-in person agrees to. Reading is separate from changing, so hunting needs no dangerous rights. */
export const READ_SCOPES = ['User.Read', 'User.Read.All', 'ThreatHunting.Read.All', 'Directory.Read.All', 'Application.Read.All', 'RoleEligibilitySchedule.Read.Directory', 'Policy.Read.All'];
/** For isolating devices. A tenant without Defender for Endpoint doesn't know these, and asking for them would end its sign-in with an error. So only the setup script approves them, and the sign-in never asks. */
export const DEVICE_SCOPES = ['Machine.Isolate', 'Machine.ReadWrite'], RULE_SCOPE = 'CustomDetection.ReadWrite.All';
export const WRITE_SCOPES = [
  'User.EnableDisableAccount.All', 'User.RevokeSessions.All', 'Application.ReadWrite.All', 'AppRoleAssignment.ReadWrite.All', 'DelegatedPermissionGrant.ReadWrite.All',
  'RoleManagement.ReadWrite.Directory', 'Policy.ReadWrite.ConditionalAccess', 'Policy.ReadWrite.Authorization', 'Policy.ReadWrite.CrossTenantAccess',
];
