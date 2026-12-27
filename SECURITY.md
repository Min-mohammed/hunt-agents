# Security

## Report a problem

Use **Security, Report a vulnerability** on this repository, so that it stays private until it is fixed. Leave real tenant data out of the report.

## What the site can and can't reach

It is guidance: pages of text, scripts and queries. It has no sign-in and no access to a tenant, and it runs nothing in your systems. What you fill in, such as a tenant ID, and a list that you turn into a script stay in your browser.

Every page carries a content security policy. Only the site's own scripts run, and the page may talk to one address, the inbox for feedback.

## Feedback

The playbook in one file can't send any. Its feedback buttons are links that open the live site's [feedback page](https://huntartex.com/feedback/) in a new tab. The address says which query, script or page it is about and which thumb was pressed. It never holds a value that you filled in.

The playbook's own pages on the live site can send it. Their content security policy allows one address, the one under `feedback` in [`site.config.json`](site.config.json). A message holds the name of the query, script or page, the thumb, and what the person wrote. [`inbox/src/save.js`](inbox/src/save.js) receives it. It adds the time and writes the message into a table that visitors can't read. It keeps no internet address and sets no cookie, and Azure's request logging (Application Insights) isn't set up for it. Once an hour, [`inbox/src/mail.js`](inbox/src/mail.js) sends what is new to the owner through [Resend](https://resend.com), which keeps a copy for 30 days. The key for that is the only secret in the function's settings. It can send mail and nothing else.

## What it doesn't protect you from

- Somebody who controls the browser, an extension in it, or the computer. Use a clean machine. In an incident, that isn't a formality.
- Somebody who can change the file you open. Builds are reproducible: run `npm ci && npm run build && node scripts/release.mjs --check`, and it compares your files with the ones in `built/`. GitHub does the same on every push and signs the result, which `gh attestation verify FILE --repo Min-mohammed/hunt-agents` checks.
- A script that you run in the wrong place, or without reading it. Try it in a tenant that isn't production first.

## If you host it

Put it on an address of its own, over HTTPS, and send these headers. A page can't set the first one for itself.

```
Content-Security-Policy: frame-ancestors 'none'
Strict-Transport-Security: max-age=31536000
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

[`scripts/azure.sh`](scripts/azure.sh) sets all of that up on Azure Static Web Apps, in your own subscription. Run it in Azure Cloud Shell. Whoever hosts a copy can change its scripts. If that matters to you, host it yourself.
