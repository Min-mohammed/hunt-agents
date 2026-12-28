---
id: prepare
path: /playbook/prepare
title: "Azure: set up your access and tools"
nav: Set up your access and tools
group: Get ready
desc: The rights you need, how to sign in safely, and how to save today's settings so that you can put them back.
---

> [!CAUTION]
> **You are responsible for what you run.** From here on the pages hold scripts that lock accounts, delete rules and stop services. Read each one, test it outside production, and get approval. The author accepts no responsibility for the result. See the [disclaimer](#/disclaimer).

Do this before you cut anything. Fill in your [incident details](#params) first. Then every command on every page has them.

## Roles you need

Hold these on a clean account, not on one the attacker may have touched.

| To do this | Entra role or Azure role |
| --- | --- |
| Disable users, revoke sessions, reset passwords from Defender | Entra SOC Identity Responder, a role in preview since June 2026 for exactly this[^entra-roles][^entra-new] |
| Disable administrators | Privileged Authentication Administrator[^revoke-user] |
| Disable devices | Cloud Device Administrator[^revoke-user] |
| Disable apps, deactivate app registrations | Cloud Application Administrator or Application Administrator[^deactivate] |
| Block sign-ins with policy | Conditional Access Administrator[^ca-flows] |
| Block app identities with policy | Conditional Access Administrator, plus Workload Identities Premium licenses to create or change the policy[^ca-wi] |
| Remove directory roles | Privileged Role Administrator |
| Restrict other tenants | Security Administrator[^xtap] |
| Change app credential restrictions | Security Administrator with Cloud Application Administrator, or Global Administrator[^app-policy] |
| Freeze user consent, app registration and guest invitations | Privileged Role Administrator[^authz-update] |
| Disable AI agents and their blueprints | Agent ID Administrator[^agent-off] |
| Remove Azure roles and create locks | Owner or User Access Administrator at that scope[^locks] |
| Act on every subscription | Global Administrator who elevates access to root scope, then gives themselves the role they need[^elevate] |
| Cancel a subscription | Owner, with no condition on the role assignment[^sub-cancel] |

## Check your way back in

Before any tenant-wide block, prove that two emergency access accounts work. Microsoft's guidance is two or more cloud-only accounts, with Global Administrator assigned as permanently active, a passkey or certificate, and exclusion from blocking Conditional Access policies.[^emergency]

```powershell risk=readonly title="Confirm both emergency accounts exist and are enabled"
'{{BREAKGLASS_1}}', '{{BREAKGLASS_2}}' | ForEach-Object {
    Get-MgUser -UserId $_ -Property Id, UserPrincipalName, AccountEnabled, OnPremisesSyncEnabled |
        Select-Object UserPrincipalName, AccountEnabled, OnPremisesSyncEnabled, Id
}
```

Then sign in with each one. An object that exists is not the same as a key that still works. If you aren't sure who had access to the keys, register new ones.

Set an alert on every sign-in by these two accounts, failed ones included. Match on the object ID, not on the name. During a lockdown they are the only door left, so an attempt that isn't yours is an emergency.

## Connect

**Never used Azure?** [How to run a script](#/how) goes through it step by step.

> [!IMPORTANT]
> Run the Bash scripts in Bash: Azure Cloud Shell, Linux or WSL. Cloud Shell can open in PowerShell. If its line starts with `PS`, type `bash` and press Enter before you paste. A Mac opens zsh by default, and zsh stumbles over comments in pasted scripts, so type `bash` first. You also need `jq`, and `kubectl` for clusters. The PowerShell scripts need PowerShell 7. The [on-premises ones](#/onprem) are the exception: they run in the PowerShell that Windows Server comes with.

#### [Entra ID (PowerShell 7)](#tab/ps)

```powershell risk=readonly title="Sign in to Microsoft Graph with the scopes this playbook uses"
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
```

#### [Azure (Bash)](#tab/bash)

```azurecli risk=readonly title="Sign in to Azure and pick the subscription"
az login --tenant "{{TENANT_ID}}"
az account set --subscription "{{SUB_ID}}"
az account show --query "{user:user.name, tenant:tenantId, subscription:name}" -o table
```

---

> [!WARNING]
> `Connect-MgGraph` asks for tenant-wide write permissions and leaves a consent grant behind. Review and remove that grant when the incident closes.

## Save the state before you change it

The copy is your evidence of what the attacker changed, and it helps you to put things back. Store it outside the tenant.

Read the last line of each script. It says whether everything was saved, or what is missing. No export can hold the secrets themselves. This one also leaves out group members, devices and people's sign-in methods.

#### [Entra ID (PowerShell 7)](#tab/ps)

```powershell risk=readonly title="Export the Entra ID configuration that containment touches"
$out = New-Item -ItemType Directory -Force -Path ".\ir-state-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
$missed = [System.Collections.Generic.List[string]]::new()
function Save-State($Name, [scriptblock] $Read) {
    $got  = @(try { & $Read 2>&1 } catch { $_ })
    $bad  = @($got | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] })
    $rows = @($got | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] })
    $file = if ($bad) { "$Name.INCOMPLETE.json" } else { "$Name.json" }
    if ($rows -or -not $bad) {
        try { $ErrorActionPreference = 'Stop'; ConvertTo-Json -InputObject $rows -Depth 20 | Out-File -FilePath (Join-Path $out $file) -Encoding utf8 }
        catch { $bad = @($_); $rows = @() }
    }
    if ($bad) { $missed.Add($Name); "FAILED  $Name, $($rows.Count) rows saved: $($bad[0].Exception.Message)" } else { "saved   $Name, $($rows.Count) rows" }
}

Save-State 'ca-policies'          { Get-MgIdentityConditionalAccessPolicy -All }
Save-State 'ca-named-locations'   { Get-MgIdentityConditionalAccessNamedLocation -All }
Save-State 'authorization-policy' { Get-MgPolicyAuthorizationPolicy }
Save-State 'token-lifetimes'      { Get-MgPolicyTokenLifetimePolicy -All }
Save-State 'xtap-default'         { Get-MgPolicyCrossTenantAccessPolicyDefault }
Save-State 'xtap-partners'        { Get-MgPolicyCrossTenantAccessPolicyPartner -All }
Save-State 'domains'              { Get-MgDomain -All | Select-Object Id, AuthenticationType, IsDefault, IsInitial, IsVerified, IsRoot, IsAdminManaged, SupportedServices, PasswordValidityPeriodInDays, PasswordNotificationWindowInDays }
Save-State 'domain-federation'    { foreach ($d in Get-MgDomain -All | Where-Object AuthenticationType -eq 'Federated') { Get-MgDomainFederationConfiguration -DomainId $d.Id | Select-Object @{ n = 'DomainId'; e = { $d.Id } }, * } }
Save-State 'role-assignments'     { Get-MgRoleManagementDirectoryRoleAssignment -All }
Save-State 'role-eligibility'     { Get-MgRoleManagementDirectoryRoleEligibilitySchedule -All }
Save-State 'oauth-grants'         { Get-MgOauth2PermissionGrant -All }
Save-State 'applications'         { Get-MgApplication -All }
Save-State 'service-principals'   { Get-MgServicePrincipal -All }
Save-State 'users'                { Get-MgUser -All -Property Id, UserPrincipalName, AccountEnabled, UserType, OnPremisesSyncEnabled | Select-Object Id, UserPrincipalName, AccountEnabled, UserType, OnPremisesSyncEnabled }
# One call for each app, so these two take longest in a big tenant
Save-State 'federated-credentials' { foreach ($a in Get-MgApplication -All -Property Id, AppId) { Get-MgApplicationFederatedIdentityCredential -ApplicationId $a.Id -All | Select-Object @{ n = 'ApplicationId'; e = { $a.Id } }, @{ n = 'AppId'; e = { $a.AppId } }, Id, Name, Issuer, Subject, Audiences, Description } }
Save-State 'app-role-assignments'  { foreach ($s in Get-MgServicePrincipal -All -Property Id) { Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $s.Id -All } }

Get-ChildItem $out -Filter *.json | Get-FileHash -Algorithm SHA256 | Export-Csv -Path (Join-Path $out 'hashes.csv') -NoTypeInformation
if ($missed.Count) { "NOT COMPLETE. Failed: $($missed -join ', ')" } else { "Saved in $out" }
```

#### [Azure (Bash)](#tab/bash)

```azurecli risk=readonly title="Export roles, locks and network rules for every subscription"
STATE="ir-state-$(date -u +%Y%m%dT%H%M%SZ)"; mkdir -p "$STATE"
save() {   # save FILE COMMAND...: a refused call is written down, and leaves no file that looks like an empty result
  local FILE="$STATE/$1"; shift
  if "$@" -o json </dev/null > "$FILE.part" && [ -s "$FILE.part" ]; then mv "$FILE.part" "$FILE"
  else rm -f "$FILE.part"; echo "NOT SAVED: $FILE" | tee -a "$STATE/not-saved.txt"; fi
}
save subscriptions.json az account list --refresh --all
SUBS=$(jq -r '.[] | select(.state=="Enabled") | .id' "$STATE/subscriptions.json")
[ -n "$SUBS" ] || echo "NOT SAVED: no enabled subscription could be read, so no roles, locks or rules" | tee -a "$STATE/not-saved.txt"
for SUB in $SUBS; do
  echo "Exporting $SUB"
  save "roles-$SUB.json"   az role assignment list --all --include-inherited --subscription "$SUB"
  save "locks-$SUB.json"   az lock list --subscription "$SUB"
  save "policy-$SUB.json"  az policy assignment list --subscription "$SUB"
  save "nsg-$SUB.json"     az network nsg list --subscription "$SUB"
  save "storage-$SUB.json" az storage account list --subscription "$SUB"
  save "vaults-$SUB.json"  az keyvault list --subscription "$SUB"
  [ -f "$STATE/vaults-$SUB.json" ] || continue
  for KV in $(jq -r '.[].name' "$STATE/vaults-$SUB.json"); do
    save "kv-$KV.json" az keyvault show --name "$KV" --subscription "$SUB"
  done
done
if [ ! -f "$STATE/subscriptions.json" ]; then echo "NOTHING WAS EXPORTED. Sign in again, then repeat."
else
  ( cd "$STATE" && { sha256sum *.json 2>/dev/null || shasum -a 256 *.json; } > hashes.txt )
  if [ -f "$STATE/not-saved.txt" ]; then echo "NOT COMPLETE. What is missing is listed in $STATE/not-saved.txt"; else echo "Saved in $STATE"; fi
fi
```

---

Microsoft Entra Backup and Recovery also keeps a daily copy of users, groups, apps, service principals and Conditional Access policies. It keeps 7 days with Entra ID P1 or P2, or up to 30 days with the Premium plan in preview, and nobody in the tenant can turn off or delete the Standard backups.[^entra-backup] It does not cover everything: group ownership, managers and app credentials are not on the recoverable list.[^entra-backup-scope]

## Turn on the logs you will need

Logs don't reach back.[^saf-app] If one is off, turn it on now and treat everything before that moment as unknown.

| Log | Tells you | Off by default? |
| --- | --- | --- |
| Service principal and managed identity sign-ins | Which app or identity got a token, and when | Kept 7 or 30 days in Entra ID. Needs a diagnostic setting to reach Sentinel[^saf-app] |
| Microsoft Graph activity | What an app read or changed in the directory | Yes. Needs Entra ID P1 or P2[^saf-app] |
| Key Vault AuditEvent | Which secret was read, by whom, from where | Yes[^saf-app] |
| Storage read, write and delete | Which blob was read, with which key or token | Yes[^saf-app] |
| Azure Activity Log | Writes and actions on resources | On, but it generally doesn't record reads[^saf-app] |
| Azure DevOps auditing | Token, pipeline and service connection use | Yes, and in preview[^saf-app] |

## Connect Azure to Defender for Cloud Apps

The Defender XDR hunts and alerts on this site find changes in Azure in the table `CloudAppEvents`. Many tenants already have that table, because Defender for Cloud Apps fills it.[^xdr-cloudapps] The Azure part is missing until somebody connects it:

1. In the Defender portal, open **Settings**, **Cloud Apps**, **App Connectors**.
2. Select **Connect an app**, then **Microsoft Azure**, then **Connect Microsoft Azure**. You need the Security Administrator role.
3. Check that the status says **Connected**.[^xdr-azure]

One connection covers all subscriptions. It collects from that moment on and brings nothing from before, and it only holds what goes through Azure Resource Manager.[^xdr-azure] So connect it today. If an attack is already running, use the Sentinel versions or the Activity Log in the Azure portal for the time before.

Check it a day later. No rows means that the hunts for Azure can't see anything either:

```kql title="Does Defender see your changes in Azure?" risk=readonly
CloudAppEvents
| where Timestamp > ago(7d) and Application == "Microsoft Azure"
| summarize Events = count(), Latest = max(Timestamp), Examples = make_set(ActionType, 10)
```

## Turn on app governance

App governance is part of Defender for Cloud Apps. It lists apps with too many permissions, apps that nobody uses, and apps that behave oddly. It can take up to 10 hours before it shows anything,[^app-gov] so it's no help in the first hour. Turn it on today: Defender portal, **Settings**, **Cloud Apps**, **App governance**.

Then make a habit of it. Look at every app with high privilege, take away what it doesn't use, and disable apps that have been idle for 30 days, unless the owner knows of a yearly job.

> [!CAUTION]
> Managed identity sign-in logs leave out the IP address, because the request starts inside Azure.[^mi-activity] You find a replayed managed identity token in the target's log, not in Entra ID.
