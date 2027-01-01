---
id: limits
path: /reference/limits
title: What was tested, and what wasn't
nav: What was tested, and what wasn't
group: About this site
desc: What was checked, what wasn't, and the questions Microsoft's documentation doesn't answer. Test these before you rely on them.
---

## How this was checked

**Nothing here has run against a live tenant.** What follows is the next best thing, and the last column says where it stops.

| Item | How it was tested | What that doesn't prove |
| --- | --- | --- |
| Kusto queries | Every one first ran on an in-memory Kusto engine against made-up logs, and had to find the planted attack and leave normal activity out. That engine reads `has` like `contains`, so it couldn't show a fault with whole words. On 26 December 2026, 129 of the 191 queries were corrected. Since then Microsoft's own Kusto emulator accepts all 191, on empty tables with Microsoft's column lists. 129 of them also ran there against planted rows, and every corrected one is among those except one Resource Graph query. Microsoft's Kusto parser checked them too | That your tables hold data, that a threshold fits your tenant, or that Sentinel and Defender XDR accept everything the emulator accepts. The Resource Graph queries never ran on Resource Graph |
| Azure CLI scripts | Every script up to 24 December 2026 ran with the real Azure CLI 2.94.1 against a simulated Azure tenant that held an attacker's leftovers. Every request was compared with Microsoft's published API definitions. After each cut, the attacker's access was tried again. Many of them changed on 26 December 2026. Not every changed script ran again. Those that did ran in Bash with a stand-in for the Azure CLI, which answered some calls and refused others. On that day the parser of the real Azure CLI 2.94.1 also read every `az` line on the site as it stands now. It knew each command and option. The exceptions are `az graph query`, which needs an extension that wasn't installed, and five lines whose options the script puts together as it runs. Every shell block passed Bash's syntax check | That the changed scripts do what they should. A parser only shows that a command and its options exist. Real delays, throttling and service quirks, or that your role allows the call |
| PowerShell scripts | Every script up to 24 December 2026 ran in PowerShell 7.4 against the same tenant, with stand-ins for the Microsoft Graph, Az and Windows commands that follow Microsoft's reference. Many of them changed on 26 December 2026. The current scripts of [K2](#/k2) and [K3](#/k3), and most of [K4](#/k4), run in PowerShell 7 against a small simulated tenant, with refused calls too. Not every other changed script ran again. Those that did had simple stand-ins for the commands. On the same day the commands and options in every PowerShell script on this site, as it stands now, were compared with Microsoft's real Microsoft Graph and Az modules, and with Microsoft's reference where a module wasn't at hand, and the older steps for Windows and Active Directory ran on Windows Server 2022 | That a real tenant answers like the stand-ins, or that the changed scripts run in Windows PowerShell 5.1. Those for Azure and Entra ID were only searched for syntax and options that 5.1 doesn't have |
| Linux, Docker, MySQL, PostgreSQL and Kubernetes steps | Ran on the real software: Ubuntu 24.04 with systemd and OpenSSH, Docker 29, MySQL 8.0, PostgreSQL 16, Kubernetes 1.34. The [web server steps](#/x3) ran on Ubuntu 26.04 with Apache, nginx and PHP. Some of these steps were corrected on 26 December 2026, and not every corrected step ran again. The corrected database statements did, on MySQL 8.4, MariaDB 11 and PostgreSQL 17 | Other versions. The test cluster had no network policy engine, so policies were checked against the documented rules |
| SQL Server statements | Those for a server of your own ran on SQL Server 2022 for Linux, in a container. The lines that turn off `xp_cmdshell` and Ole Automation couldn't run to the end there, because that edition doesn't have them. What only Azure SQL Database knows, the firewall rules kept inside a database and `DBCC FLUSHAUTHCACHE`, was compared with Microsoft's documentation | SQL Server on Windows, older versions, Azure SQL Database and Managed Instance |
| Scripts added on 25 December 2026: [emergency Conditional Access policies](#/policies), the search for [what they left behind](#/sweep), and other steps that were added on that day | Less than the rest. The Microsoft Graph scripts ran in PowerShell 7.4 with stand-ins, and every policy they send was compared with Microsoft's published Graph definitions. The Azure scripts ran in Bash with a stand-in for the Azure CLI, and their direct API calls were compared with the published definitions | That they work in a tenant, even a simulated one. The Exchange, Purview, SharePoint, Teams, AD FS, Entra Connect and Azure Arc commands never ran. They were only compared with Microsoft's documentation. Try these in a lab first. The Resource Graph queries on the sweep page weren't run |
| The scripts that [stop everything on your own list](#/lists), added on 25 December 2026 | The current scripts ran in PowerShell 7 against a small simulated tenant kept in memory: practice run, real run, a practice run afterwards and the undo, after which the tenant was compared with how it began. Refused and throttled calls were imitated too. An earlier version also ran in the PowerShell 5.1 of a real Windows Server 2022, and its two commands for Active Directory ran in a real domain. The requests of that version were compared with Microsoft's published Graph and Azure definitions. Lists with code, quotes and formulas in them were tried, and none got into a script | That they work in a real tenant, or that the current version runs in PowerShell 5.1. Do a practice run first, then try the real one on one test account |
| The scripts for [Active Directory, domain controllers, Windows servers](#/onprem), [hypervisor hosts](#/x4) and [IIS](#/s21), added on 26 December 2026 | Every one ran on real Windows with its own PowerShell 5.1, in a made-up company with two domain controllers, 1,600 accounts, a certificate authority, a web server and a child domain. That was Windows Server 2022, with two exceptions: the lines for Windows LAPS and for Hyper-V ran on Windows Server 2025. The script about [trusts](#/d8) had a second forest on the other side. Nearly all that change something had wrong input, a practice run, a real run, a second run and, where there is one, the undo. A separate machine played the attacker and tried the same thing before and after. The lists had to find rights, programs and policies that were hidden in dozens of ways, and leave out look-alikes. An earlier version of the account scripts also ran with 20,000 more people. In the end the [whole lockdown](#/d10) ran in one go, and back. The domain was built again on Windows Server 2025 and on a German Windows Server 2019, and most of the scripts ran there too. The scripts for IIS, the one that [closes a machine](#/tier0/isolate) and the one that stops the [services of the cloud link](#/d7/services) also ran on Windows Server 2022 and 2025 with all updates | The controllers with Windows Server 2022 had no updates since the spring of 2022, and those with 2025 had the ones until January 2026. Newer updates, older versions of Windows, other languages, slow lines, read-only controllers and dozens of controllers weren't tried. Neither were web applications on .NET 2.0 or 3.5. We didn't wait for the end of the backup on the lockdown page. What your own programs do without these roads, only you can find out. There was no real Configuration Manager, WSUS, RADIUS server, AD FS or Entra Connect, only services with the same names. The machines had no other company's security tools on them |
| Whether Microsoft Defender stops the scripts | On 26 December 2026 it read all 184 PowerShell scripts on this site, on Windows Server 2022 and 2025, once as a file and once as pasted text. Every protection was on, and 17 of its rules against attacks were set to block. It let them all run, and it found nothing in the files of the site itself. It did block Microsoft's test text, so it was awake. The scripts named at the end of the row above also really ran with it on | That it lets them run tomorrow, because its rules change every day, or that other products do. Do a practice run on one of your own machines before you need them |
| Commands of other makers: VMware, Cisco, Fortinet, Palo Alto, SharePoint, GitHub | Compared with the maker's own pages. The lines that switch [GitHub Actions](#/x5/builds) off and on also ran, against a simulated GitHub | That the others run. Most pages say so beside them |
| The script that [reads every name again](#/prove/read-every-name-again), added on 28 December 2026 | It ran with Microsoft's own command line against a made-up tenant, 40 times: people, apps, managed identities and deleted names, rights through groups, long lists, and parts that were refused. It only ever read, and it never called something closed that it couldn't read | That it reads everything in a real tenant. **None was tried.** Some parts may come back as `NOT READ`, because the Azure CLI isn't allowed to see them everywhere |
| The scripts for [a key vault that was read](#/vault), added on 28 December 2026 | Every one ran with Microsoft's own command line against a simulated vault: practice run, real run, second run, undo, missing rights and wrong input. The one that says what a secret opens got 22 made-up secrets, and none of them was ever printed | That they work on a real vault. **None was tried.** Real delays, and certificate companies that are connected to a vault, weren't there |
| The steps for AI agents in [K4](#/k4/agents), added on 26 December 2026 | The current scripts ran in PowerShell 7 against a small simulated tenant: practice run, real run, second run and undo, with wrong input and refused calls too. It knows only the addresses, methods and permissions in Microsoft's reference, and refuses anything else. An earlier version also ran in the PowerShell 5.1 of a real Windows Server 2022 | That they work in a real tenant, or with your licence. The current scripts didn't run in PowerShell 5.1 |
| The scripts for [AWS](#/aws), added on 26 December 2026 | Every one ran with Amazon's own command line against a simulated AWS: wrong input, practice run, real run, a second run, missing rights, and the undo. The attacker's keys were tried before and after, and a separate program worked out from the policies that were left whether they still opened anything | That they work in a real account. **None was tried.** Slow answers and a wrong clock were imitated. Real delays, limits, organization rules and very large accounts weren't there. The [AWS page](#/aws/what-only-a-real-account-can-show) lists what to try first |
| The scripts for [Google Cloud](#/gcp), added on 26 December 2026 | The same, with Google's own command line. Every request and answer was compared with Google's published API descriptions | That they work in a real project. **None was tried.** Whether a token still opened something was worked out from Google's documentation, by a simulator that was written for this. Nobody has published an ARTEX attack there, so the pages carry over what it does in AWS and Azure. The [Google Cloud page](#/gcp/what-only-a-real-project-can-show) lists what to try first |
| The four scripts that copy the settings and try an old credential again, for [AWS](#/aws-prove) and [Google Cloud](#/gcp-prove) | They ran like the other cloud scripts. Each loop had to see a cut land, and had to say "not proven" when nobody cut anything, when the credential had expired, and when it was refused from the start | The time that a real cloud takes. That is what the loops are for |
| The two scripts that do the same for [Active Directory](#/onprem-prove) | They ran on Windows Server 2022, in the same made-up company with two domain controllers. The loop saw an account go off and a password reset twice, on both controllers. It had to say "not proven" after a single reset, with a controller that didn't answer, and when nobody cut anything. The copy was compared with the directory, up to a group of 1,600 members, and a changed policy came back from it | Domains with read-only controllers, or with more than two |
| The scripts of the first check for [AWS](#/aws-check), [Google Cloud](#/gcp-check), and [Windows and Linux](#/onprem-check), added on 31 December 2026 | The two for the cloud ran with Amazon's and Google's own command lines against simulated clouds with planted traces, missing rights and several regions or projects. The one for Windows ran on Windows Server 2022 with Microsoft Defender on, with and without administrator rights. The one for Linux ran on Ubuntu 24.04 and AlmaLinux 9. Nothing on the machines or in the clouds was different afterwards | That they find it in a real account, or on a computer where the attacker used other names. The traces were planted after public reports. **No real break-in was looked at.** For [Azure](#/check), the clicks come from Microsoft's documentation, and the two searches ran on Microsoft's emulator with made-up data |
| The lists and searches on [Indicators (IOCs)](#/iocs), added on 1 January 2027 | The page names the source of every value and says whether it was compared with the original. The copied lists and the ready searches for Defender and Sentinel ran on Microsoft's Kusto emulator. In every table, a planted trace had to be found and an ordinary row left alone | That an address is still the attacker's, or that a search finds it in a real workspace. None was tried |
| The search for [your own indicators](#own), added on 1 January 2027 | For every type and every table, a planted trace was found on Microsoft's Kusto emulator, and an ordinary row and a later one were left alone. Reading was tried with mixed text, made-up .csv files and our own list | That every layout of a .csv file is read right. Check the list before you search. Nor that a search finds something in a real workspace. None was tried |
| The hunts for AWS | They ran on a Kusto engine against made-up CloudTrail rows, with one planted attack and normal activity in each. Microsoft's Kusto parser checked them | That they find it in a real workspace. None was tried |
| The hunts for Google Cloud | They ran on Microsoft's Kusto emulator with made-up logs. The filters for Logs Explorer weren't run at all | That they find it in the logs of a real project |
| The 34 [detections](#/detections) for Azure, AWS and Google Cloud | The Kusto queries ran on Microsoft's emulator and the Athena SQL on Trino, with planted attacks and near misses. The AWS rules and the vault rule also ran on published samples of real intrusions. Google's SQL ran on another engine, and the filters on a small reader of our own. The import files were compared with Microsoft's schema | That they work in a real tenant, account or project, that a threshold fits yours, or that the import succeeds |
| The hunts for GitHub, Okta, hypervisors and the new ones for on-premises | They ran on a Kusto engine against made-up rows. Microsoft's Kusto parser checked them. Those for changed policies, new administrators, commands on a controller and forged tickets also ran on events that a real Windows domain wrote during such attacks | That they find it in a real workspace, or that your controllers write these events down |
| The guides called How to run a script, for [Azure](#/how), [AWS](#/aws-how), [Google Cloud](#/gcp-how), [your own network](#/onprem-how) and [other systems](#/other-how), and the lines **Where to run it**, added on 26 December 2026 | Every step in Amazon's, Google's and Microsoft's consoles was taken from their documentation on that day. The Graph modules that the Azure guide installs hold every command that this site uses from them. That was checked in Microsoft's own container | That a button still has the same name or place. Nobody clicked through the steps in a real account for this. The lines that install a module didn't run |
| How AWS, Google Cloud and Windows treat a stolen credential, on the pages about [AWS](#/aws-tokens), [Google Cloud](#/gcp-tokens) and [on-premises](#/onprem-tokens) | Compared with the makers' documentation on 26 December 2026. Where it says nothing, the page says so | That your settings are the defaults |
| Attack descriptions | Taken from the linked reports | That your attacker does the same |

Rehearse in a test tenant before you rely on any of it.

<!-- only: console -->
## How the console was checked

**The console hasn't run against a live tenant either.** The finished file ran in Google Chrome against a simulated Microsoft cloud that answers on Microsoft's own host names, checks the caller's rights on every request and keeps the result.

The console's code changed on 26 December 2026, after the tests in this table. They weren't repeated on the new file. What ran again is the console’s own test of its engine and its gate on the practice tenant, and one walk through the new file in Chromium with the practice tenant: hunt, plan, cut, proof, undo and report.

It changed again on 27 December 2026, with [five safety corrections and six smaller ones](#/changes). Each of them was tried in Google Chrome against a simulated Microsoft cloud, on the old file and on the new one, and the console's own test ran again. The rest of the table wasn't repeated.

The page [“Is it contained?”](#/changes) was added on 28 December 2026. It has 64 checks of its own on the practice tenant, with things left open, parts refused and logs that stopped, and it was tried in Chromium. **It never ran on a real tenant.** Compare its first result there with the Azure portal before you show it to a customer.

| Item | How it was tested | What that doesn't prove |
| --- | --- | --- |
| Setup script | Ran with the real Azure CLI, twice in a row, for both modes. The app had no secret, one browser address, one assigned person and only the permissions it lists | That your organization's policies let you register an app or approve permissions |
| Sign-in | Microsoft's own sign-in library, with a one-time code and a proof key. No token was found in the browser's storage | Conditional Access, MFA prompts and other sign-in rules in your tenant |
| Requests | Every request the page made was compared with Microsoft's published API definitions. Every Microsoft Graph call was checked against the permissions that Microsoft documents for it | Behavior that the definitions don't describe |
| Hunts | The first sweep ran through both query services, on a Kusto engine with made-up logs | That a browser may call the Log Analytics API directly. Microsoft doesn't say. If it can't, the console asks Microsoft Graph instead, and that way was tested too |
| Cuts | Every cut and all six tenant-wide switches ran and were read back. Whatever can be undone was undone, and the tenant was compared before and after. Tokens stolen before the cut were tried again and refused | How long your tenant takes, and what your applications do without the access |
| Trouble | Throttling, locks, missing rights, a lost answer, an ended session, a reload, a missing approval, and an attacker who returns after the cut | Every other way in which a real tenant can surprise you |
| Browsers | Chrome at four screen sizes. WebKitGTK 2.52, which shares its engine with Safari, for the practice tenant, a sign-in and a cut | Safari itself, Firefox and Edge |

<!-- /only -->

<!-- only: ai -->
## How the AI guide was checked

**No real AI service has been tried.** What was tested is everything around it: what it gets to see, what it can do, and what happens when it is wrong or hostile.

| Item | How it was tested | What that doesn't prove |
| --- | --- | --- |
| The connection | Stand-ins for the Anthropic and OpenAI formats, for Azure OpenAI and for a local server, answering in small pieces, with wrong keys, refusals, limits and answers that break off | That a real service behaves as its documentation says |
| What it can do | A hostile stand-in called tools that don't exist, claimed to have disabled accounts and sent web code, while changes were unlocked. Nothing reached the tenant and nothing was loaded | That what it suggests is right |
| What it gets wrong | Rows, addresses, names and numbers that don't exist were marked as such | That a wrong conclusion from real rows is noticed. Only you can do that |
| Hidden names | None of the test tenant's names, addresses and IDs was in any request that left the page | That your logs never hold a name where nobody expects one |
| Queries it writes | All tested hunts pass the check, and 20 queries that reach outside the workspace were refused | That a query of its own finds what it should |
| Text from the attacker | Instructions planted in a log row were announced as such, to the AI and to the person | That no model falls for a cleverer one |

How good the advice is depends on the model you connect, and hasn't been measured.

**An AI may refuse to help.** The logs of an attack look like an attack, and a model can take your question for one. Try yours before you need it.

- **Claude** may decline work like this, defensive or not. The guide then asks the next Claude model that Anthropic allows for it, and tells you. Anthropic's [Cyber Verification Program](https://support.claude.com/en/articles/14604842) clears people who do incident response.
- **Azure OpenAI** has a content filter that can stop a question or an answer. Look at the filter of that deployment.
- **A small model** can sound sure and be wrong. If the guide says that a model has too little room, believe it.

<!-- /only -->
## Open points

These matter during an incident, and the documentation is silent or unclear. Each has a test you can do in a lab in under an hour.

| Question | What we know | How to test |
| --- | --- | --- |
| Does the managed identity `revokeTokens` call stop a stolen token? | It exists in one preview version of the API and says it revokes past tokens.[^mi-revoke-spec] No Microsoft response guidance mentions it | Take a token, send the call, and replay every 30 seconds for an hour |
| How fast does Azure refuse a token after a service principal is disabled? | Graph took one to two minutes in one lab.[^lab] Nothing equivalent is published for Resource Manager, Key Vault or Storage | Disable a test app and replay on each service |
| Does removing a role stop a token that is in use right now? | Microsoft says role changes take up to 10 minutes[^rbac-ts] | Replay during a removal and write down the time |
| How long do storage services cache a revoked delegation key? | The documentation warns of a delay and gives no number[^st-uds] | Read a blob with a user delegation SAS in a loop, then revoke |
| Does stopping an App Service app also stop Kudu? | Microsoft's pages disagree. One says that Kudu keeps running,[^app-settings] another that Git deployment fails while the app is stopped.[^app-git] A setting can stop both together,[^app-stop] and [K7](#/k7/compute) uses it | Stop a test app and request its `scm` address |
| Which calls does a read-only lock let through? | Microsoft lists examples, not every action[^locks] | Try the actions that matter to you, such as Run Command, with the lock on |
| Can you renew an AI service's keys while key sign-in is off? | The documentation covers each step, not the order[^ai-localauth] | Turn key sign-in off on a test account, then renew |
| Does a read-only lock stop a subscription from moving to another management group? | The lock article doesn't mention it[^locks] | Lock an empty subscription and try to move it |

## What isn't covered

- Alibaba Cloud, Oracle Cloud and others. AWS, Google Cloud and on-premises have pages, hunts and kill switches here.
- Microsoft 365 content, such as mail, Teams and SharePoint, beyond the checks in [What they left behind](#/sweep).
- Azure Databricks, Machine Learning and Synapse commands.
- Restoring a whole Active Directory from backup. [Restore normal operations](#/recover/if-no-domain-controller-can-be-trusted) has the points that you can't repair on the day, and a link to Microsoft's guide.
- Domains on Samba or other directories, and Windows versions that get no more updates.
- Legal, privacy and notification duties.

## About attribution

Each scenario names who reported what. Three things to keep in mind:

- **ARTEX is a tool, not a group.** Several unrelated actors use it, and a match on its strings says nothing about who is behind it.
- **Some scenarios aren't attributed to it.** Those pages say so. They are here because an agent with a shell can do them, and because they're hard to contain.
- **The lab run is a lab.** The Mizan Chain environment was built to be attacked. Its timings show what is possible, not what is typical.

## Licences and credits

- Interface: Fumadocs UI, MIT License, © Fuma. Icons: Lucide, ISC License, and in part MIT License. Fonts: Geist and JetBrains Mono, SIL Open Font License. The full list is in [Open-source notices](#/notices).
- Queries adapted from agent-driven-intrusion-hunting, a library by the author of this site, MIT License.[^lib]
- Rules and the anonymised event sample behind one chart from ThreatDefence, MIT License, © 2026 ThreatDefence Pty Ltd and contributors.[^td-artex]
- Facts about the lab run come from two public articles.[^mizan1][^mizan2] The dataset itself is licensed for non-commercial use only,[^dataset] and nothing from it is included here.
- Microsoft, Azure, Entra and Defender are trademarks of Microsoft. This site is a [personal project](#/author) and isn't endorsed by Microsoft.
