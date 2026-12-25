// Is every step of DART's containment guidance (14 December 2026) in the playbook, at the place the coverage page says?
// The list below was written from DART's two documents, not from the playbook. Run it after a build: node tests/dart.mjs
import fs from 'node:fs';
import path from 'node:path';
const GEN = path.resolve(import.meta.dirname, '../src/gen');
const page = (id) => { try { return JSON.parse(fs.readFileSync(`${GEN}/pages/${id}.json`, 'utf8')); } catch { return null; } };
/** What a reader sees: code is stored as coloured pieces, prose as HTML */
const text = (o) => Array.isArray(o) ? o.map(text).join('\n') : !o || typeof o !== 'object' ? (typeof o === 'string' ? o.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"') : '')
  : o.k === 'code' ? o.t + '\n' + o.c.map((l) => l.filter((x) => typeof x === 'string').join('')).join('\n') : Object.entries(o).filter(([k]) => k !== 'k').map(([, v]) => text(v)).join('\n');
const stepOf = (p, id) => { let hit = null; const walk = (b) => { if (!b || typeof b !== 'object') return; if (b.k === 'step' && b.id === id) hit = b; for (const v of Object.values(b)) if (typeof v === 'object') walk(v); }; walk(p.blocks); return hit; };
/** [what DART asks for, page, step or null for the whole page, words that have to be there] */
const NEED = [
  // before acting
  ['Name who approves disruptive actions', 'kill', null, /One named person owns the decision/],
  ['Export logs and configuration first', 'prepare', null, /Save the state before you change it/],
  ['Emergency accounts work and are excluded', 'prepare', null, /two emergency access accounts work/],
  ['Alert on every emergency account sign-in', 'prepare', null, /alert on every sign-in/i],
  ['Emergency account keys re-registered', 'k10', 'hold', /passkey/i],
  ['Out-of-band communication', 'first15', null, /coordinate somewhere else/],
  ['App governance turned on', 'prepare', null, /app governance[\s\S]*10 hours/i],
  // phase 1, applications
  ['Named location of attacker addresses, kept current', 'policies', 'places', /Attacker addresses[\s\S]*Update-MgIdentityConditionalAccessNamedLocation/],
  ['Named location of corporate networks', 'policies', 'places', /Corporate network/],
  ['Block malicious addresses for workload identities', 'policies', 'apps', /ServicePrincipalsInMyTenant[\s\S]*includeLocations/],
  ['Block workload identities at high risk', 'policies', 'apps', /servicePrincipalRiskLevels[\s\S]*high/],
  ['Policy limits: single-tenant apps, no managed identities, no groups', 'policies', 'apps', /managed identit[\s\S]*group/i],
  ['Record owners, credentials, permissions', 's2', 'record', /AppOwners/],
  ['Turn off sign-in for the app', 's2', 'disable', /AccountEnabled:\$false/],
  ['Deactivate the registration', 's2', 'disable', /isDisabled/],
  ['Remove all owners', 's2', 'disable', /Remove-MgApplicationOwnerByRef/],
  ['Remove client secrets', 's2', 'creds', /Remove-MgApplicationPassword/],
  ['Rotate secrets the app could read', 's2', 'rotate', /vault secrets/],
  ['Remove unneeded API permissions', 's2', 'return', /Remove-MgServicePrincipalAppRoleAssignment/],
  ['Hold 90 minutes', 's2', 'hold', /90 minutes/],
  ['Hold a day for managed identities', 'k5', 'hold', /25 hours|every token has expired/],
  ['Key Vault roles at the tenant root', 'sweep', 'root', /Key Vault Administrator[\s\S]*Key Vault Secrets User/],
  ['Certificate or federation in place of a secret', 's2', 'return', /certificate|federat/i],
  ['Re-enable the app and watch it', 's2', 'return', /isDisabled = \$false/],
  ['If it falls again, find out how the new secret leaked', 's2', 'return', /new credential/i],
  // phase 2, identity
  ['CAP 1 MFA for all', 's10', 'mfa', /Require MFA for all users/],
  ['CAP 2 phishing-resistant MFA for administrators', 'policies', 'admins', /00000000-0000-0000-0000-000000000004/],
  ['CAP 3 only from corporate locations', 'k1', 'block', /outside the response network/],
  ['CAP 4 legacy authentication', 's10', 'legacy', /exchangeActiveSync/],
  ['CAP 5 medium and high sign-in risk', 'policies', 'risk', /signInRiskLevels[\s\S]*medium[\s\S]*everyTime/],
  ['CAP 6 block high user risk', 'policies', 'risk', /userRiskLevels[\s\S]*block/],
  ['CAP 7 device code flow, meeting rooms excluded', 'policies', 'flows', /deviceCodeFlow[\s\S]*meeting room/i],
  ['CAP 8 Graph command-line tools and Graph Explorer', 'k4', 'tools', /14d82eec-204b-4c2f-b7e8-296a70dab67e[\s\S]*de8bc8b5-d9f9-48b1-a8ad-b748da725064/],
  ['CAP 9 security info only from known places', 'policies', 'methods', /urn:user:registersecurityinfo/],
  ['CAP A Teams and Exchange for critical staff', 'k1', 'block', /Office365/],
  ['CAP B block everyone else', 'k1', 'block', /Block all user sign-ins/],
  ['CAP C block all workload identities', 'k5', 'ca', /ServicePrincipalsInMyTenant/],
  ['Revoke all sessions', 'k2', 'revoke', /revokeSignInSessions/],
  ['Reset all administrators, identity verified', 's12', 'passes', /passwordProfile[\s\S]*video|video[\s\S]*passwordProfile/i],
  ['Shut down Entra Connect', 's15', 'sync', /Stop-Service ADSync/],
  ['Shut down AD FS', 's15', 'adfs', /Stop-Service adfssrv/],
  ['Unexpected access: Bastion', 'sweep', 'bastion', /bastionHosts/i],
  ['Unexpected access: Intune', 'sweep', 'intune', /deviceManagement\/roleAssignments/],
  ['Unexpected access: Defender for Endpoint', 'sweep', 'defender', /Endpoint roles|Roles/],
  ['Unexpected access: Purview and Exchange', 'sweep', 'mailroles', /Connect-IPPSSession[\s\S]*Get-RoleGroupMember/],
  ['Unexpected access: Key Vault', 'sweep', 'root', /Key Vault/],
  // phase 3, control
  ['Domain names', 's12', 'domains', /List every domain/],
  ['App owners', 's9', 'owners', /Remove-MgApplicationOwnerByRef/],
  ['Role assignments at management group, subscription, group', 's8', 'roles', /management-groups/],
  ['Arc: remote access and machine configuration off', 'sweep', 'arc', /incomingconnections\.enabled false[\s\S]*guestconfiguration\.enabled false/],
  ['Arc: extensions, and offline or unknown machines', 'sweep', 'arc', /extensions[\s\S]*Disconnected/],
  ['Data Factory', 'sweep', 'factory', /Microsoft\.DataFactory\/factories/],
  ['Storage: roles, keys, containers', 's7', 'rotate', /keys renew/],
  ['Automation and App Service changes', 's8', 'others', /microsoft\.automation\/automationaccounts/],
  ['New or changed infrastructure', 'sweep', 'changes', /microsoft\.network\/bastionhosts[\s\S]*microsoft\.compute\/virtualmachines/],
  ['Intune: antivirus, configuration, scripts', 'sweep', 'intune', /auditEvents[\s\S]*antivirus/i],
  ['Defender for Endpoint: alerts and unsigned scripts', 'sweep', 'defender', /unsigned script/],
  ['Mail: enhanced filtering', 'sweep', 'mail', /EFSkip/],
  ['Mail: configuration analyzer', 'sweep', 'mail', /Configuration analyzer/i],
  ['Mail: forwarding', 'sweep', 'mail', /AutoForwardingMode/],
  ['Mail: delegates', 'sweep', 'mail', /Get-EXOMailboxPermission/],
  ['Mail: investigations, priority accounts, overrides, outbound malware', 'sweep', 'mail', /priority accounts[\s\S]*override|override[\s\S]*priority accounts/i],
  // phase 4, harden
  ['Consent only by administrators', 'recover', null, /consent[\s\S]*administrator/i],
  ['Least privilege, fewer than five full administrators', 's12', null, /Fewer than five Global Administrators/],
  ['User Access Administrator at the root', 's12', 'root', /User Access Administrator/],
  ['Self-service reset off for administrators', 's12', 'passes', /allowedToUseSSPR = \$false/],
  ['Self-service reset for users', 'recover', null, /self-service password reset/i],
  ['Guest access restricted', 'recover', null, /guest/i],
  ['Basic publishing credentials off', 's4', 'basic', /basicPublishingCredentials|basic auth/i],
  ['Workstations locked down', 'recover', null, /workstation/i],
  ['SharePoint and OneDrive: no Anyone links, expiry', 'sweep', 'sharing', /ExternalUserSharingOnly[\s\S]*ExternalUserExpireInDays/],
  ['Teams: named domains, no unmanaged accounts', 'sweep', 'sharing', /AllowTeamsConsumer \$false/],
  ['Billing and Enterprise Agreement', 'sweep', 'billing', /billingRoleAssignments/],
  ['Immutable backups for identity servers', 'recover', null, /immutable/i],
  ['Identity servers in a group of their own', 'recover', null, /resource group of their own/i],
  // phase 5, reconnect
  ['Lift the lockdown policies, then watch', 'recover', null, /IR-01[\s\S]*IR-05/],
  ['User risk from block to password change', 'recover', null, /passwordChange/],
  ['Update named locations', 'recover', null, /named locations/i],
  ['Administrators to cloud-only accounts', 'recover', null, /cloud-only/i],
  ['Entra Connect and AD FS from new installations', 'recover', null, /new installation/i],
];
let bad = 0;
for (const [what, id, step, re] of NEED) {
  const p = page(id), t = p && (step ? stepOf(p, step) : p.blocks);
  const ok = !!t && re.test(text(t));
  if (!ok) { bad++; console.log('  MISSING', what, `(${id}${step ? '/' + step : ''})`); }
}
// the coverage page has to name every one of them, with a link to the same place
const cover = page('dart'), site = JSON.parse(fs.readFileSync(`${GEN}/site.json`, 'utf8')), at = Object.fromEntries(site.pages.map((p) => [p.id, p.path]));
const html = JSON.stringify(cover?.blocks ?? '');
for (const [what, id, step] of NEED) if (!html.includes(`${at[id]}${step ? '#' + step : ''}\\"`)) { bad++; console.log('  NOT ON THE COVERAGE PAGE', what, `(${id}${step ? '/' + step : ''})`); }
console.log(bad ? `\n${bad} open` : `\nall ${NEED.length} steps of DART's guidance are there, and the coverage page links to each`);
process.exit(bad ? 1 : 0);
