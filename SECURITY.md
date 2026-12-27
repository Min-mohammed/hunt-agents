# Security

## Report a problem

Use **Security, Report a vulnerability** on this repository, so that it stays private until it is fixed. Leave real tenant data out of the report.

## What the console can and can't reach

It is one HTML file. It runs in your browser, as the person who is signed in, and there is no server behind it.

- **Sign-in.** Microsoft's own library (MSAL) with an authorization code and a proof key. The app registration has no secret. Tokens are kept in memory and are gone when the tab closes. They are never written to storage, to a case file or to the log.
- **Network.** The page carries a content security policy that lets it talk to `login.microsoftonline.com`, `graph.microsoft.com`, `management.azure.com` and `api.loganalytics.azure.com`, and to nothing else. Only the scripts that were in the file when it was built may run.
- **Changes.** Every request to Microsoft Graph and Azure Resource Manager passes one gate, [`src/console/safety.ts`](src/console/safety.ts). Reads go through, but only to Microsoft's own addresses. Searches in Sentinel's logs only read, and don't pass the gate. A change goes through only while changes are unlocked, and only with a method and an address that the console uses for its own changes. An address is refused if the browser or Microsoft could read it as another one: with dots that climb, also encoded, with a `#`, or with anything but the version of Azure's interface behind the question mark. So is a change with headers of its own. A batch may hold sign-outs and nothing else. A change is refused if its address or its contents name the signed-in person, the console's own app or an emergency account, or if the console marked it as a change against one of them. The exception is a request that gives something back: switching a protected account on again goes through, and so does giving it a right. A sign-in rule may name them only to leave them out, and it is refused unless it leaves out the signed-in person and every emergency account.
- **What the console never does.** Deleting a person or an app. Deleting anything in Azure but role assignments, federated trusts of managed identities, run commands on a machine and the console's own locks. Resetting a person's password. Adding a secret or a certificate. Asking for a secret or a key. Running a script on a machine.
- **What the gate doesn't check.** An undo gives roles, vault access and app approvals back, puts federated trusts back, and restores the default rule for other tenants. The gate doesn't search the contents of those requests, and doesn't judge who gets a role or whom a trust names. Nor does it search a network card for names, because the card is written back whole, with its tags. For other changes it checks at most the kind of contents and not every value. It also can't see when a cut reaches a protected account another way, such as through a group it is in or an app it uses. So read the exact request on the screen before you approve it.
- **Two credentials it can replace.** The keys of a storage account, and the publishing password of a web app. Azure answers a new storage key with the account's keys, so they reach the browser. The console doesn't show or keep them.
- **Pasted secrets.** Tokens, keys and SAS links are read in the page to find out whose they are, then dropped.
- **Case files.** They hold names, IDs, addresses, query results and the requests that were sent. They also hold the scripts of the run commands that the console planned to delete, and a script can contain a password. Treat them as confidential. When you merge one, plans in it are dropped, and so is an undo that holds a request the console would never make. For a cut that came in with a file, the screen shows every request that undo would send before you send it. **Try again** on such a cut can send requests from the file too, and they pass the same gate.

## Feedback

The console and the playbook in one file can't send any. Their feedback buttons are links that open the live site's [feedback page](https://huntartex.com/feedback/) in a new tab. The address says which query, script or page it is about and which thumb was pressed. It never holds a value that you filled in.

The playbook's own pages on the live site can send it. They have no sign-in and no access to a tenant, and their content security policy allows one address, the one under `feedback` in [`site.config.json`](site.config.json). A message holds the name of the query, script or page, the thumb, and what the person wrote. [`inbox/src/save.js`](inbox/src/save.js) receives it. It adds the time and writes the message into a table that visitors can't read. It keeps no internet address and sets no cookie, and Azure's request logging (Application Insights) isn't set up for it. It isn't on the same address as the console. Once an hour, [`inbox/src/mail.js`](inbox/src/mail.js) sends what is new to the owner through [Resend](https://resend.com), which keeps a copy for 30 days. The key for that is the only secret in the function's settings. It can send mail and nothing else.

## If you connect an AI

This is only in `hunt-agents-ai.html`. The other two files have no code for it.

- **What it can do.** The list is in [`src/ai/tools.ts`](src/ai/tools.ts) and has nine entries. It reads rows of a result, searches the playbook, looks up names, runs or proposes the tested hunts, and puts a query or a suggestion on the screen. It has no tool that confirms a name, unlocks changes, approves a cut or sends one. Its connection to the tenant refuses anything but reads, also while changes are unlocked, and the gate in `safety.ts` stands behind that.
- **What it gets.** Your questions, the board and rows that the hunts found. Tokens, passwords, keys and SAS signatures are taken out first. For a service outside this computer, names, addresses and IDs are replaced by stand-ins as well, unless you switch that off. That is a filter and not a guarantee. **What was sent** shows every request, word for word.
- **Where it goes.** Straight from your browser to the service you chose. The content security policy of this build also allows the addresses in [`src/ai/hosts.json`](src/ai/hosts.json), and nothing else.
- **Your key.** It stays in the page's memory until you close it or switch the AI off. It is never stored, logged or written to a case file. Use a key made for this, with a spending limit, and delete it afterwards.
- **Text from the attacker.** Logs can hold text that is meant for an AI. Rows are marked as evidence with a mark that changes every time, and text that talks to an AI is pointed out to it and to you. If it falls for one anyway, the worst it can do is suggest something wrong, with the row next to it.
- **Queries it writes.** They are refused if they reach outside the workspace, call another service or run code. They get a row limit and the hunt window, and a person presses Run.
- **What it writes.** Shown as text. No links, pictures or web code from an answer are ever opened.
- **Hermes and other agents.** They bring tools of their own, such as a terminal or web access, and this page can't limit those. Switch them off for this.
- **Azure OpenAI in the tenant under attack.** Whoever holds rights there can read its keys and logs. Use one somewhere else.

## What it doesn't protect you from

- Somebody who controls the browser, an extension in it, or the computer. Use a clean machine. In an incident, that isn't a formality.
- Somebody who can change the file you open. Builds are reproducible: run `npm ci && npm run build && node scripts/release.mjs --check`, and it compares your files with the ones in `built/`. GitHub does the same on every push and signs the result, which `gh attestation verify FILE --repo Min-mohammed/hunt-agents` checks. A build with your own `AI_HOSTS` differs, as it should.
- A person who is allowed to use it and shouldn't be. The setup script lets only assigned people sign in. Keep that list short.

## If you host it

Put it on an address of its own, over HTTPS, and send these headers. A page can't set the first one for itself.

```
Content-Security-Policy: frame-ancestors 'none'
Strict-Transport-Security: max-age=31536000
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

[`scripts/azure.sh`](scripts/azure.sh) sets all of that up on Azure Static Web Apps, in your own subscription. Run it in Azure Cloud Shell. Each customer still connects their own tenant with their own app registration, so whoever hosts the page gets no access to anyone's tenant and sees none of their data. Whoever hosts it can change the page, though. If that matters to you, host it yourself.
