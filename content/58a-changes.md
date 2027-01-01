---
id: changes
path: /changes
title: What changed
nav: What changed
group: About this site
desc: The corrections and additions to this site, the newest first, and what the date at the end of every page means.
---

The date at the end of a page says when it was last compared with its sources: the documentation of Microsoft, Amazon and Google, and the reports on attacks. It doesn't say that its scripts ran on a real system. [What was tested, and what wasn't](#/limits) says that.

Clouds change without notice. The older the date, the more reason to check a command before you rely on it.

## 1 January 2027

- **A shorter menu.** Every step opens one list of at most eight pages. The hunting queries, the attack scenarios and the kill switches are one line each, and their own pages list them.
- **Technical names.** Attacks, kill switches and hunting queries now carry the names that the trade uses, such as [Leaked client secret](#/s2) or [Kerberoasting to DCSync](#/os1). The search still finds them by their old names, and every address, script and query stayed as it was.
- **Habits of an AI agent on your website.** A [new hunt](#/s5/hunt-web-agent-habits) and a [scheduled alert](#/detections/a-visitor-with-the-habits-of-an-ai-attack-agent) for the web logs of App Service, Application Gateway and IIS, and a [log for nginx](#/recognize/what-only-your-own-proxy-sees). They build on 393 attacks that a researcher recorded in a lab.
- **Your own indicators.** [Upload a .csv file or paste a mixed list](#own) under Incident details, in place of typing one address. The page finds the indicators in it, you can correct the type of each one, and the searches are filled with all of them.
- **Indicators (IOCs).** [A new page](#/iocs) with the addresses, file hashes, domains, user agents and names that reports on attacks with ARTEX and other AI agents have published. Each one has its source, its age and how sure the source is. Copy them as lists for KQL, or with a ready search for Defender or Sentinel.

## 31 December 2026

- **Was ARTEX here?** A first check for people without a suspect and without a security product: for [Azure and Microsoft 365](#/check) in the browser, and one script each for [AWS](#/aws-check), [Google Cloud](#/gcp-check), and [Windows and Linux](#/onprem-check). There is nothing to fill in, and nothing changes.
- **Remove ARTEX.** [A new page](#/remove) on what there is to take out, in which order, and which traces it leaves on computers.
- **The cut list starts empty.** In [the first 15 minutes](#/first15/build-your-cut-list) for Azure, two boxes were ticked from the start. Whoever didn't see that got steps for things that weren't stolen.
- **Help in more countries.** [Who to call](#/first15/call-for-help-early) now has the lists of response teams for Europe and for the rest of the world, and the police.
- **Easier to use.** Pages that a browser translates no longer go blank. Printed pages use the whole sheet. A script that you copy tells you which values are still empty. The search knows more everyday words, such as “uninstall”, “am I hacked” and “police”.
- **How to recognize ARTEX.** [A new page](#/recognize) with the names it goes by, the habits it can't hide, and searches for Splunk, Elastic, Sigma and the log files of a Linux web server.
- **Common questions.** [Short answers](#/questions) to what people ask about ARTEX: whether it is malware, who made it, whether blocking addresses helps, and what to do when its name is in your logs.
- **What to do in your role.** [A short list for each job](#/roles), from a small business without an IT department to developers, managers and factories.

## 30 December 2026

- **Curly quotes in incident details.** A name with a curly quote (“ or ’) in it, such as one copied from a document, could end the quoted text in a PowerShell command and run what came after it. Every quote is now taken out of a value before it goes into a script. If you copied a script with such a name in it, copy it again.

## 29 December 2026

- **Azure Data Factory.** [A new page](#/s22) on data pipelines that are turned against you: how it works, three new hunts, and scripts that save a factory, stop it, and renew the keys of its agents in your network. No public report shows ARTEX doing this so far, and the page says so. Data Factory is also in [Attacks by product](#/products) and [Contain one Azure service](#/services).

## 28 December 2026

- **Azure hunts in Defender XDR read another table.** They used `CloudAuditEvents`, which only tenants with Defender for Cloud have. The hunts and scheduled alerts for changes in Azure now read `CloudAppEvents`, and they name who made each change. That table needs [Azure connected to Defender for Cloud Apps](#/prepare/connect-azure-to-defender-for-cloud-apps) first. The two hunts in Kubernetes logs stay on `CloudAuditEvents`, because the other table has no such logs.
- **Why something is only partly stopped.** On every switch board, a small “Why?” stands beside what the switches don't stop in full. It says what each flipped switch did, why something is left, and what ends it.
- **Compromised key vault.** [A new page](#/vault) on containing all the secrets, certificates and keys that were in a vault: list them, find out what each one opens, replace them, and check what is still missing.
- **Is it contained?** [Verify containment](#/prove) now starts with how to answer that question, and with a read-only script that lists what one person, app or managed identity can still do.
<!-- only: console -->
- **The console checks the containment.** The new page “Is it contained?” reads the tenant again, says what is closed, what is open and what it couldn't see, and saves a page for the customer. It only reads, and it also works for cuts that were made by hand.
<!-- /only -->

## 27 December 2026

<!-- only: docs -->
- **Guidance only.** Everything on this site is something you read and run yourself. You don't sign in to anything here.
<!-- /only -->
<!-- only: console -->
- **Five safety corrections in the console.** If you cut with the console before this date, read these.
  - The console's own app stays protected after you name an emergency account. Until now it could be cut like any other app, and the console would have signed itself out.
  - If the page closes in the middle of a cut, the console says afterwards what was sent, what is unknown and what was never sent, and you can finish the cut. What was sent can be undone, where an undo exists.
  - [Block every sign-in](#/k1) could make its policy twice when Microsoft answered with an error, and undo switched only one off. Now it makes one, and undo reads back whether the block is really off. If you used this switch before, look under Conditional Access for a second policy called “IR-01 Block all user sign-ins”.
  - [Revoke every user session](#/k2) stopped at about 11,000 people and still said that it had worked. Now it reaches everyone in tenants of up to 20,000 people, and above that it signs nobody out and sends you to the script.
  - Enter no longer removes an emergency account in the unlock window, and removing one asks first.
- **Six more corrections in the console.**
  - Every tenant has a case of its own. Until now, signing in to another tenant in the same browser replaced the open case with an empty one.
  - After a reload you can read the board, the cuts and the report without signing in, and save them as files. Changing something still needs the sign-in.
  - If your sign-in doesn't cover Log Analytics, the console no longer asks you to sign in again and again. Microsoft Graph reads the logs instead, and the Hunt page says so.
  - Pasted names no longer go missing in a long text. Plain words are looked up too, and the console names what it didn't find.
  - The names under a result are complete, and each one is there once. Your own account and the emergency accounts have a lock and can't be picked.
  - Stopping a web app is no longer switched on in advance, because its publishing password can't be brought back. If you want it to go with the cut, switch it on.
<!-- /only -->

## 26 December 2026

- **Feedback.** Every query and script has a thumbs up, a thumbs down and a place to write. Every page says when it was last checked and has a link to report a mistake. [What is sent when you use them](#/feedback).
- **Where to run it.** Every script and search says where to run it, what to fill in and what to expect. There is a page for people who have never done it: [Azure](#/how), [AWS](#/aws-how), [Google Cloud](#/gcp-how), [your own network](#/onprem-how) and [other systems](#/other-how).
- **On-premises scripts.** All of them have now run on Windows Server exactly as they are shown. The lists of programs no longer open a program that lies on another computer, and the scripts for [IIS](#/x3) no longer open a web site's folder there. Windows would sign you in on that computer, and it can be the attacker's. If you copied a script for Windows before 26 December 2026, 23:00 UTC, copy it again.
- **Links in web folders.** The search for planted pages in [scenario 18](#/s18) now also names links. A web server follows them, but the search doesn't, so until now it said nothing about files behind a link.
- **Lists that Excel changed.** The scripts that read a saved list now also read one with semicolons, which Excel writes in many countries. This is in [D7](#/d7) and [scenario 12](#/s12).
- **IIS scripts and Microsoft Defender.** The scripts of [scenario 21](#/s21) no longer look into the process that holds passwords (LSASS). A rule of Microsoft Defender took that for a theft.
- **Everything was checked.** Every claim, script and query was compared with its source. 129 of the 191 queries were corrected, and many scripts. If you copied a query or a script before 26 December 2026, 14:00 UTC, copy it again.
- **On-premises kill switches.** New pages to shut an attacker out of [Active Directory and Windows servers](#/onprem), to protect [the most important machines](#/tier0), and on [IIS servers that were taken over](#/s21).
- **AWS and Google Cloud.** New pages on attacks, hunts, detections and kill switches for [AWS](#/aws) and [Google Cloud](#/gcp).
- **One menu in five steps**, page names in plain words, and an address of its own for every page.

## 25 December 2026

- **First version.** The playbook for Azure and Entra ID.

<!-- only: public -->
Every single change is in the [history on GitHub](@repo@/commits/main).
<!-- /only -->
