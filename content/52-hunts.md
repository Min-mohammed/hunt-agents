---
id: hunts
path: /hunts
title: "Hunts: ready-made searches for your logs"
nav: All hunts
group: Find the attacker
desc: Every search on this site in one place. Copy one, run it in Microsoft Sentinel or Defender XDR, and see whether they were here.
---

Each hunt comes in two versions, with what a real hit looks like, what is usually harmless, and where to go next. Set your time window and suspects once in the [incident details](#params), and every query fills itself in.

## Run a hunt

#### [Microsoft Sentinel](#tab/sentinel)

1. In the Azure portal, open **Microsoft Sentinel**, pick your workspace, then **Logs**. In the Defender portal, open **Investigation & response**, **Hunting**, **Advanced hunting**.
2. Copy the **Sentinel** version. The two `let` lines at the top set the window, so the time picker doesn't matter.
3. Run it. If a table isn't found, that log isn't connected. Write it down as a gap, not as a clean result.
4. Read **A real hit** below the query before you read the rows.

#### [Defender XDR](#tab/xdr)

1. In the Defender portal, open **Investigation & response**, **Hunting**, **Advanced hunting**.
2. Copy the **Defender XDR** version and run it. The default history is 30 days.
3. For cloud and Key Vault tables you need Microsoft Defender for Cloud on that subscription.[^xdr-audit][^xdr-kv]
4. To run a query on a schedule, save it as a custom detection. It needs `Timestamp`, an entity column and `ReportId` in the output.

---

> [!TIP]
> If a Sentinel workspace is connected to the Defender portal, you can run the Sentinel version in Advanced hunting too.[^xdr-sentinel] That is the easiest way to get both sets of tables in one query.

## All hunts

:::huntindex
:::

## Start here

When you have an address, an app ID or an account, run these three first.

{{query:footprint}}

{{query:ioc-sweep}}

{{query:client-timeline}}

## Scope with Resource Graph

Resource Graph answers questions about the present, on every subscription at once. Run these in **Azure Resource Graph Explorer**, or with `az graph query -q`.

{{code:arg-roles}}

{{code:arg-vault-policies}}

{{code:arg-identity-hosts}}

{{code:arg-open-doors}}

## Where these come from

Several queries are adapted from a companion library with many more: a Sentinel workbook and a set of Defender XDR hunts and custom detections, under the MIT License.[^lib] Each hunt card links to the matching entries there. Others are adapted from published rules by ThreatDefence, also under the MIT License.[^td-hunts] The rest were written for this site.

Every query passed Microsoft's Kusto parser against the documented table columns. None has run against a live tenant. Expect to tune thresholds.
