# Security

## Report a problem

Use **Security, Report a vulnerability** on this repository, so that it stays private until it is fixed. Leave real tenant data out of the report.

## What the console can and can't reach

It is one HTML file. It runs in your browser, as the person who is signed in, and there is no server behind it.

- **Sign-in.** Microsoft's own library (MSAL) with an authorization code and a proof key. The app registration has no secret. Tokens are kept in memory and are gone when the tab closes. They are never written to storage, to a case file or to the log.
- **Network.** The page carries a content security policy that lets it talk to `login.microsoftonline.com`, `graph.microsoft.com`, `management.azure.com` and `api.loganalytics.azure.com`, and to nothing else. Only the scripts that were in the file when it was built may run.
- **Changes.** Every request passes one gate, [`src/console/safety.ts`](src/console/safety.ts). Reads go through. A change goes through only while changes are unlocked, only if it has the shape of one that the console makes, and never if it names the signed-in person, the console's own app or an emergency account.
- **What isn't in that list.** Deleting a person or an app. Deleting anything in Azure but role assignments, federated trusts of managed identities, run commands on a machine and the console's own locks. Resetting a password. Adding a secret or a certificate. Reading a secret or a key. Running a script on a machine.
- **Pasted secrets.** Tokens, keys and SAS links are read in the page to find out whose they are, then dropped.
- **Case files.** They hold names, IDs, addresses, query results and the requests that were sent. Treat them as confidential. When you merge one, plans in it are dropped, requests that the console would never make are removed, and undo shows you the raw request first.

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
