/** Every single event that came from the attacker's addresses. Only the console has this hunt: what was signed in to and reached from there is read out of its rows. */
const HEAD = (platform: string) => `// ============================================================
// HUNT: Everything that came from the attacker's addresses, in order
// PLATFORM: ${platform}
// MITRE ATT&CK: Initial Access > Valid Accounts: Cloud Accounts (T1078.004)
// ============================================================
let hunt_window_start = datetime({{HUNT_START}});
let hunt_window_end = datetime({{HUNT_END}});
let attacker_ips = dynamic(["{{ATTACKER_IP}}"]);`;
const s = `${HEAD('Sentinel (SigninLogs, AADNonInteractiveUserSignInLogs, AADServicePrincipalSignInLogs, AuditLogs, AzureActivity, AZKVAuditLogs, AzureDiagnostics, StorageBlobLogs, MicrosoftGraphActivityLogs, DeviceLogonEvents, SecurityEvent)')}
let oid_claim = "http://schemas.microsoft.com/identity/claims/objectidentifier";
union isfuzzy=true
    (SigninLogs | where TimeGenerated between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project TimeGenerated, Plane = "User sign-in", Identity = UserPrincipalName, ObjectId = UserId, Operation = AppDisplayName, Target = ResourceDisplayName, SourceIp = IPAddress, Outcome = tostring(ResultType)),
    (AADNonInteractiveUserSignInLogs | where TimeGenerated between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project TimeGenerated, Plane = "User token refresh", Identity = UserPrincipalName, ObjectId = UserId, Operation = AppDisplayName, Target = ResourceDisplayName, SourceIp = IPAddress, Outcome = tostring(ResultType)),
    (AADServicePrincipalSignInLogs | where TimeGenerated between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project TimeGenerated, Plane = "App sign-in", Identity = ServicePrincipalName, ObjectId = ServicePrincipalId, Operation = "Token issued", Target = ResourceDisplayName, SourceIp = IPAddress, Outcome = tostring(ResultType)),
    (AuditLogs | where TimeGenerated between (hunt_window_start .. hunt_window_end) and tostring(InitiatedBy.user.ipAddress) in (attacker_ips)
    | project TimeGenerated, Plane = "Entra ID", Identity = tostring(InitiatedBy.user.userPrincipalName), ObjectId = tostring(InitiatedBy.user.id), Operation = OperationName,
              Target = coalesce(tostring(TargetResources[0].userPrincipalName), tostring(TargetResources[0].displayName), tostring(TargetResources[0].id)), SourceIp = tostring(InitiatedBy.user.ipAddress), Outcome = Result),
    (AzureActivity | where TimeGenerated between (hunt_window_start .. hunt_window_end) and CallerIpAddress in (attacker_ips)
    | project TimeGenerated, Plane = "Resource Manager", Identity = Caller, ObjectId = tostring(todynamic(Claims)[oid_claim]), Operation = OperationNameValue, Target = _ResourceId, SourceIp = CallerIpAddress, Outcome = ActivityStatusValue),
    (AZKVAuditLogs | where TimeGenerated between (hunt_window_start .. hunt_window_end) and CallerIpAddress in (attacker_ips)
    | project TimeGenerated, Plane = "Key Vault", Identity = "", ObjectId = tostring(todynamic(Identity).claim[oid_claim]), Operation = OperationName, Target = coalesce(Id, RequestUri), SourceIp = CallerIpAddress, Outcome = tostring(HttpStatusCode)),
    (AzureDiagnostics | where TimeGenerated between (hunt_window_start .. hunt_window_end) and ResourceType == "VAULTS" and Category == "AuditEvent" and column_ifexists("CallerIPAddress", "") in (attacker_ips)
    | project TimeGenerated, Plane = "Key Vault", Identity = "", ObjectId = coalesce(column_ifexists("identity_claim_oid_g", ""), column_ifexists("identity_claim_http_schemas_microsoft_com_identity_claims_objectidentifier_g", "")),
              Operation = OperationName, Target = coalesce(column_ifexists("id_s", ""), column_ifexists("requestUri_s", "")), SourceIp = column_ifexists("CallerIPAddress", ""), Outcome = tostring(toint(column_ifexists("httpStatusCode_d", real(null))))),
    (StorageBlobLogs | where TimeGenerated between (hunt_window_start .. hunt_window_end) | extend SourceIp = tostring(split(CallerIpAddress, ":")[0]) | where SourceIp in (attacker_ips)
    | project TimeGenerated, Plane = "Storage", Identity = "", ObjectId = RequesterObjectId, Operation = OperationName, Target = Uri, SourceIp, Outcome = StatusCode),
    (MicrosoftGraphActivityLogs | where TimeGenerated between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project TimeGenerated, Plane = "Microsoft Graph", Identity = "", ObjectId = coalesce(ServicePrincipalId, UserId), Operation = RequestMethod, Target = RequestUri, SourceIp = IPAddress, Outcome = tostring(ResponseStatusCode)),
    (DeviceLogonEvents | where TimeGenerated between (hunt_window_start .. hunt_window_end) and RemoteIP in (attacker_ips)
    | project TimeGenerated, Plane = "Device logon", Identity = strcat(AccountDomain, @"\\", AccountName), ObjectId = "", Operation = LogonType, Target = DeviceName, SourceIp = RemoteIP, Outcome = ActionType),
    (SecurityEvent | where TimeGenerated between (hunt_window_start .. hunt_window_end) and EventID in (4624, 4625) and IpAddress in (attacker_ips)
    | project TimeGenerated, Plane = "Device logon", Identity = TargetAccount, ObjectId = "", Operation = strcat("Logon type ", LogonType), Target = Computer, SourceIp = IpAddress, Outcome = iff(EventID == 4624, "LogonSuccess", "LogonFailed"))
| sort by TimeGenerated asc
| take 10000`;
const x = `${HEAD('Defender XDR (EntraIdSignInEvents, EntraIdSpnSignInEvents, GraphAPIAuditEvents, CloudKeyVaultEvents, CloudStorageAggregatedEvents, CloudAppEvents, DeviceLogonEvents, IdentityLogonEvents)')}
// Storage rows are summaries of several calls, with the time the summary starts.
union isfuzzy=true
    (EntraIdSignInEvents | where Timestamp between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project Timestamp, Plane = "User sign-in", Identity = AccountUpn, ObjectId = AccountObjectId, Operation = Application, Target = ResourceDisplayName, SourceIp = IPAddress, Outcome = tostring(ErrorCode)),
    (EntraIdSpnSignInEvents | where Timestamp between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project Timestamp, Plane = "App sign-in", Identity = ServicePrincipalName, ObjectId = ServicePrincipalId, Operation = "Token issued", Target = ResourceDisplayName, SourceIp = IPAddress, Outcome = tostring(ErrorCode)),
    (GraphAPIAuditEvents | where Timestamp between (hunt_window_start .. hunt_window_end) and IpAddress in (attacker_ips)
    | project Timestamp, Plane = "Microsoft Graph", Identity = "", ObjectId = coalesce(ServicePrincipalId, AccountObjectId), Operation = RequestMethod, Target = RequestUri, SourceIp = IpAddress, Outcome = ResponseStatusCode),
    (CloudKeyVaultEvents | where Timestamp between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project Timestamp, Plane = "Key Vault", Identity = "", ObjectId = AccountObjectId, Operation = ActivityName, Target = RequestUri, SourceIp = IPAddress, Outcome = tostring(HttpStatusCode)),
    (CloudStorageAggregatedEvents | where Timestamp between (hunt_window_start .. hunt_window_end) | extend SourceIp = column_ifexists("IPAddress", column_ifexists("IpAddress", "")) | where SourceIp in (attacker_ips)
    | project Timestamp = DataAggregationStartTime, Plane = "Storage", Identity = "", ObjectId = AccountObjectId, Operation = tostring(OperationNamesList), Target = strcat(StorageAccount, "/", StorageContainer), SourceIp,
              Outcome = strcat(SuccessfulOperationsCount, " succeeded, ", FailedOperationsCount, " failed")),
    (CloudAppEvents | where Timestamp between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | extend Azure = Application == "Microsoft Azure"
    | project Timestamp, Plane = iff(Azure, "Resource Manager", Application), Identity = AccountDisplayName, ObjectId = coalesce(AccountObjectId, OAuthAppId),
              Operation = iff(Azure, coalesce(tostring(RawEventData.operationName.value), tostring(RawEventData.operationName), tostring(parse_json(tostring(RawEventData.authorization)).action), ActionType), ActionType),
              Target = iff(Azure, coalesce(tostring(RawEventData.resourceId), tostring(parse_json(tostring(RawEventData.authorization)).scope), ObjectId), ObjectName), SourceIp = IPAddress,
              Outcome = iff(Azure, coalesce(tostring(RawEventData.status.value), tostring(RawEventData.status)), "")),
    (DeviceLogonEvents | where Timestamp between (hunt_window_start .. hunt_window_end) and RemoteIP in (attacker_ips)
    | project Timestamp, Plane = "Device logon", Identity = strcat(AccountDomain, @"\\", AccountName), ObjectId = "", Operation = LogonType, Target = DeviceName, SourceIp = RemoteIP, Outcome = ActionType),
    (IdentityLogonEvents | where Timestamp between (hunt_window_start .. hunt_window_end) and IPAddress in (attacker_ips)
    | project Timestamp, Plane = "Domain logon", Identity = AccountUpn, ObjectId = AccountObjectId, Operation = LogonType, Target = coalesce(DestinationDeviceName, DeviceName), SourceIp = IPAddress, Outcome = ActionType)
| sort by Timestamp asc
| take 10000`;
export const FROM_IP = {
  t: 'Everything from the attacker’s addresses, in order', cat: 'Scope and containment checks', m: 'Initial Access > Valid Accounts: Cloud Accounts (T1078.004)',
  look: 'Any row whose outcome is a success. It shows an identity they can use, or something they reached.', noise: 'An address that your own people or a large proxy use as well.',
  next: 'Mark what is theirs, send it to the timeline, and open “What they reached” to take every name out of these rows and contain it.', s, x, pages: ['hunts'],
};
