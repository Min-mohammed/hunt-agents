---
id: iocs
path: /playbook/iocs
title: Published indicators of ARTEX and other AI agents (IOCs)
nav: Indicators (IOCs)
group: Find the attacker
env: [azure, aws, gcp, onprem, other]
checked: 2027-01-01
desc: The addresses, files, domains and names that reports on attacks by AI agents have published. Each one with its source and its age, and ready to copy as KQL.
---

An indicator of compromise, or IOC, is a trace that an attacker left somewhere else: an address, a file, a name. Find one in your own logs, and the same attacker may have been there. This list brings together what was published about ARTEX and nine other AI agent tools, as of **1 January 2027**. It doesn't update itself.

> [!WARNING]
> **An address tells you where the attacker was, not where they are.** Addresses get new owners, sometimes within days. The FBI says to look into its addresses before blocking them, because they may belong to harmless services by now.[^q-psa] So search with this list, and look into every hit. Don't paste it into a firewall.

## The list

:::iocs
:::

## Use it in a search

1. Choose the tool and the kind of trace, and press **Copy as KQL**. You get one `let … = dynamic([…])` statement for each kind.
2. Paste it above your own query, in Advanced hunting in Defender or under Logs in Sentinel. Then use the name in it, for example:

```kql title="Your own query, below the copied lists" risk=readonly
DeviceNetworkEvents
| where Timestamp > ago(30d)
| where RemoteIP in (ARTEX_IPs)
| summarize Times = count(), First = min(Timestamp), Last = max(Timestamp) by DeviceName, RemoteIP, InitiatingProcessFileName
```

3. Or choose **Search for Defender** or **Search for Sentinel**, and the query is already below the lists. It shows when, where, who and what for each hit.

A scheduled rule in Sentinel can't be longer than 10,000 characters.[^i-limits] The page tells you when a list is too long for one. Then take fewer values, or upload the .csv as a watchlist.

## Search for your own indicators

You have a list of your own, from a report, a partner or the police? [Upload the .csv file, or paste everything into one box](#own). The page finds the addresses, domains, links, hashes, accounts, files and IDs in it and says what each one is. Change the type where it's wrong. Then:

- **Addresses and IDs** go into every search on this site that takes a list of them, such as [the sweep for known addresses](#/hunts/hunt-ioc-sweep).
- **Everything** goes into one search for Defender or Sentinel, ready to copy.

The list stays in your browser and is never sent anywhere. Scripts that block or switch something off don't use it.

## How old is too old

This is our own rule of thumb. It counts from the day something was last seen, or else from the day it was reported.

| Trace | Getting old after | Old after | Why |
| --- | --- | --- | --- |
| IP address | 30 days | 90 days | Rented servers and proxies change hands quickly |
| Domain or link | 60 days | 180 days | It can expire, be cleaned or be sold |
| File hash, user agent, file name | Never | Never | A file keeps its hash for good. But the attacker can change the file or the name at any time |

Old doesn't mean useless. ARTEX came out in July 2026, so an address from October still belongs in a search through your logs of October.

## How sure is sure

- **High:** a report ties it to an attack.
- **Medium:** it's on a list of a known security company, without a word on what it did. Most of the addresses are of this kind. Cisco Talos[^i-talos] and ReversingLabs[^i-rl] found many of them because a screen of ARTEX answered there.
- **Low:** suspected, or used by many others too.
- **Servers where only the tool's screen was seen:** the tool was installed there when somebody scanned the internet. It may be a researcher or a test. These are switched off until you ask for them.

Under every value you can see whether it was compared with the original report, by us or in the audit of Saied Atef.[^i-audit] For long lists we compared a sample, and the value says so. The rest comes from the collections below as it is.

## Which tools are in it

| Tool | What was reported |
| --- | --- |
| ARTEX and its copies, such as AntiFox, ScopeWeaver and Ling | [What ARTEX is](#/artex). By far the most traces |
| CyberStrikeAI | Attacks on Linux servers,[^i-cyberstrike] often by people who also use ARTEX |
| Cairn | Attacks on web applications, also by a group tied to China[^i-cairn][^i-cairn-z] |
| Hermes | A general AI agent that attackers turned into a botnet[^i-carbonato] and used against a ministry[^i-thai] |
| Strix | Used against online shops, next to Cairn and Hermes[^i-gambit] |
| PentestGPT | Used by the group UAT-10147 once it was inside[^i-uat] |
| CLPZ | Used against the Brazilian government, by the account of one company[^i-clpz] |
| PentAGI, HexStrike | Few traces from attacks. Most of these are names from the tool's own code |
| Villager | **No confirmed attack.** These traces show that the tool ran[^i-villager] |
| AI agent, not named | The report speaks of an AI agent and doesn't say which |

## Where the list comes from

Every value names its first sources. To find them, we used these public collections on GitHub, and then went back to the original reports:

- Cipher Cortex,[^i-cc] ThreatDefence,[^i-td] Dale Sapalonah,[^i-ati] TeroSec,[^i-ts] and Saied Atef, who checks such lists against their sources[^i-audit]
- Cisco Talos,[^i-talos] Wiz,[^i-wiz] Unit 42,[^i-u42] Arctic Wolf[^i-awn] and CISA[^i-cisa]
- Most notes are in the words of the report or collection, shortened. The collections of Dale Sapalonah and TeroSec are under the licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Left out are values that everybody uses, such as GitHub, the addresses of AI models and ordinary browsers, and lists that don't say where a value comes from. Some collections carry many more addresses, among them that of Defensive Networks.[^i-dn] Most of those are servers where only a screen was seen.

## You have a hit

1. **Read its note and its age.** An old address alone proves nothing. A file hash or a name such as `artex-pentest/1.0` is a strong sign.
2. **Look at what happened there.** The same computer or account, ten minutes before and after.
3. **Look for the habits.** [How to recognize ARTEX](#/recognize) says what it does whatever it's called.
4. **If it's real, start containing.** The first 15 minutes for [Azure](#/first15), [AWS](#/aws-first15), [Google Cloud](#/gcp-first15) or [your own network](#/onprem-first15).

**No hit proves little.** Attackers rent new addresses for each attack, and much of their traffic comes through home connections of strangers. [The hunts](#/hunts) look for what the agents do, and that changes less.
