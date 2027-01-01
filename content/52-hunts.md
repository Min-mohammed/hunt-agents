---
id: hunts
path: /hunts
title: "Hunting ARTEX: KQL queries for Sentinel and Defender XDR"
nav: Hunting queries
also: All hunts
group: Find the attacker
desc: Every KQL query for hunting ARTEX and other AI agents, by topic. Copy one, run it in Microsoft Sentinel or Defender XDR, and see whether they were here.
---

Pick a topic, or search for a word, a table or a technique. Set your time window and suspects once in the [incident details](#params), and every query fills itself in. If you have a list of addresses, domains or hashes, [upload or paste it](#own).

## All hunts

:::huntindex
:::

## Start here

**You have nothing yet, only a worry?** Do the first check for [Azure and Microsoft 365](#/check), [AWS](#/aws-check), [Google Cloud](#/gcp-check) or [Windows and Linux](#/onprem-check). It needs no suspect.

When you have an address, an app ID or an account, run these three first.

{{query:footprint}}

{{query:ioc-sweep}}

{{query:client-timeline}}

## Run a hunt

Most queries come in two versions, one for Microsoft Sentinel and one for Defender XDR. Those for AWS, Google Cloud, GitHub, Okta and hypervisors, and a few others, are for Sentinel only, and a few are for Defender XDR only. Each one says what a real hit looks like, what is usually harmless, and where to go next.

#### [Microsoft Sentinel](#tab/sentinel)

1. In the Azure portal, open **Microsoft Sentinel**, pick your workspace, then **Logs**. In the Defender portal, open **Investigation & response**, **Hunting**, **Advanced hunting**.
2. Copy the **Sentinel** version. The two `let` lines at the top set the window, so the time picker doesn't matter. The hunts for the time after a cut use **Time of the cut** instead, so fill that in too.
3. Run it. If a table isn't found, that log isn't connected. Write it down as a gap, not as a clean result.
4. Read **A real hit** below the query before you read the rows.

#### [Defender XDR](#tab/xdr)

1. In the Defender portal, open **Investigation & response**, **Hunting**, **Advanced hunting**.
2. Copy the **Defender XDR** version and run it. The default history is 30 days.
3. Check that the table can hold data at all. If one of these is missing, an empty result says nothing:
   - Tables that start with `Cloud`, except `CloudAppEvents`: Microsoft Defender for Cloud.[^xdr-audit] Only the two hunts in Kubernetes logs still use `CloudAuditEvents`.
   - `CloudKeyVaultEvents`: also Defender for Key Vault on that subscription.[^xdr-kv]
   - `CloudStorageAggregatedEvents`: also the current Defender for Storage plan, switched on for the whole subscription and not only for one storage account.[^xdr-storage]
   - `EntraIdSignInEvents` and `EntraIdSpnSignInEvents`: a Microsoft Entra ID P2 license.[^xdr-signin][^xdr-spn]
   - `OAuthAppInfo`: app governance, [switched on](#/prepare).[^xdr-oauth]
   - Tables that start with `Device`: Microsoft Defender for Endpoint.[^xdr-device]
   - `IdentityDirectoryEvents`: Microsoft Defender for Identity.[^xdr-identity]
   - `CloudAppEvents`: Microsoft Defender for Cloud Apps, with the Microsoft 365 activities connected.[^xdr-cloudapps] The hunts for changes in Azure also need its [Azure connector](#/prepare/connect-azure-to-defender-for-cloud-apps), which somebody has to connect by hand.
4. To run a query on a schedule, save it as a custom detection. Microsoft recommends that the output has `Timestamp` and `ReportId` from the same event, and a column that names the account, device or mailbox. For Defender for Endpoint tables, add `DeviceId`.[^det-custom]

---

> [!TIP]
> If a Sentinel workspace is connected to the Defender portal, you can run the Sentinel version in Advanced hunting too.[^xdr-sentinel] That is the easiest way to get both sets of tables in one query.

## Scope with Resource Graph

Resource Graph answers questions about the present, on every subscription at once. Run these in **Azure Resource Graph Explorer**, with the scope at the top set to your tenant root management group. Or run them with the Azure CLI in Bash. Keep the single quotes, because the queries have double quotes in them:

```azurecli risk=readonly title="Run a query from the tenant root group down"
az graph query --management-groups "{{TENANT_ID}}" --first 1000 -q '<the query>'
```

One run returns at most 1,000 rows.[^arg-paging] If you get 1,000, there may be more. First add a last line to the query that sorts it by its ID column: `| order by assignmentId asc` for the roles, `| order by vaultId asc, objectId asc` for the access policies, `| order by id asc` for the other two. Without it, the pages can overlap and miss rows. Then run it once as it is, again with `--skip 1000`, then `--skip 2000`, and so on.

Without `--management-groups`, the list of roles leaves out every role inherited from a management group.[^arg-scope] Three kinds of roles are still missing from it: roles held through an Entra group, which [scenario 1, step 1](#/s1/evict) finds; eligible roles that can be switched on, which [scenario 8, step 1](#/s8/evict) lists for one user on one subscription; and roles at the root scope `/`, which are in [scenario 12, step 2](#/s12/root). So an empty list doesn't prove that an identity has no rights.

{{code:arg-roles}}

{{code:arg-vault-policies}}

{{code:arg-identity-hosts}}

{{code:arg-open-doors}}

## Where these come from

Several queries are adapted from a companion library with many more: a Sentinel workbook and a set of Defender XDR hunts and custom detections, under the MIT License.[^lib] Where that library has a match, the hunt card links to it. Others are adapted from published rules by ThreatDefence, also under the MIT License.[^td-hunts] The rest were written for this site.

Every query passed Microsoft's Kusto parser against the documented table columns. None has run against a live tenant. Expect to tune thresholds.
