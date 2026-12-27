---
id: source
path: /reference/source
title: Read the code and check it
nav: Read the code
group: About this site
needs: public
desc: Where the code is, what to read first, and how to check that the page in front of you was made from it.
---

Everything on this site is on GitHub under the MIT license: [@repo@](@repo@). Read it before you trust it, or ask somebody you trust to read it.

## What to read first

The scripts for your own domain and servers are plain files in [powershell](@repo@/tree/main/powershell), and the pages show those very files. [tests/onprem-tested.json](@repo@/blob/main/tests/onprem-tested.json) has the fingerprint of every version, and names the ones that got a small correction after their last run on Windows Server.

<!-- only: docs -->
This site has no sign-in. It sends nothing but the feedback that you choose to send. If you use the page that turns [your own list](#/lists) into a script, start with [src/lists/lists.ts](@repo@/blob/main/src/lists/lists.ts): the list is read in the page and goes nowhere.

<!-- /only -->
| Your question | The file that answers it |
| --- | --- |
<!-- only: console -->
| What can the console change in my tenant? | [src/console/safety.ts](@repo@/blob/main/src/console/safety.ts). Every request to Microsoft Graph and Azure Resource Manager passes it, and a change to an address that isn't on its list isn't sent. It refuses cuts that name you, the console's own app or an emergency account. It doesn't check everything: [SECURITY.md](@repo@/blob/main/SECURITY.md) says where it stops. Searches in Sentinel's logs only read, and don't pass it |
| What does each cut send? | [src/console/actions.ts](@repo@/blob/main/src/console/actions.ts) |
| Where do my tokens go? | [src/console/auth.ts](@repo@/blob/main/src/console/auth.ts). Microsoft's own library signs you in, and the tokens stay in the tab's memory |
| Which permissions does it ask for? | [src/console/scopes.ts](@repo@/blob/main/src/console/scopes.ts), and [src/console/setup.ts](@repo@/blob/main/src/console/setup.ts) for the script that registers it |
| Who does it talk to? | [src/console/api.ts](@repo@/blob/main/src/console/api.ts) is the only file that calls Microsoft Graph, Azure and the log service. Microsoft's library in `auth.ts` signs you in and renews the sign-in. [scripts/console.mjs](@repo@/blob/main/scripts/console.mjs) writes the list of addresses that the browser allows |
| What can the AI guide do, and what does it see? | [src/ai/tools.ts](@repo@/blob/main/src/ai/tools.ts) and [src/ai/mask.ts](@repo@/blob/main/src/ai/mask.ts). [src/ai/brains.ts](@repo@/blob/main/src/ai/brains.ts) is the only file that calls an AI. The console without AI has none of the three |
<!-- /only -->
| What does feedback send? | [src/ui/feedback.tsx](@repo@/blob/main/src/ui/feedback.tsx) on the pages, and [inbox/src/save.js](@repo@/blob/main/inbox/src/save.js) where it arrives. [Send feedback](#/feedback) says it in words |
| What happens to a list that I upload? | [src/lists/lists.ts](@repo@/blob/main/src/lists/lists.ts). It is read in the page and goes nowhere |

[SECURITY.md](@repo@/blob/main/SECURITY.md) says how to report a problem, and what this design doesn't protect you from.

## Watch what it sends

<!-- only: console -->
You don't have to read code for this one. Open the browser's developer tools with F12, choose **Network**, and use the console. Before you sign in, nothing goes out. Afterwards you see Microsoft's addresses, and the address of your AI if you connected one.
<!-- /only -->
<!-- only: docs -->
You don't have to read code for this one. Open the browser's developer tools with F12, choose **Network**, and use the site. You see its own pages, and your feedback if you send some. What you fill in stays in the browser.
<!-- /only -->

## Check the file

The same code always gives the same file, byte for byte. So you can compare the file you have with the code you read.

- [ ] Take the file from the folder [built](@repo@/tree/main/built), and not from a mail or a chat.
- [ ] Compare its checksum with [SHA256SUMS](@repo@/blob/main/built/SHA256SUMS).
- [ ] Better: build it yourself, and let the last line compare your files with ours.

```bash title="Checksum of a file, or of a copy on a website"
sha256sum hunt-agents-docs.html                      # on a Mac: shasum -a 256 hunt-agents-docs.html
curl -s @site@/playbook/ | sha256sum                # the same file on this site
```

```powershell title="The same in PowerShell"
Get-FileHash .\hunt-agents-docs.html
Invoke-WebRequest @site@/playbook/ -OutFile page.html; Get-FileHash .\page.html
```

```bash title="Build it yourself. You need Git and Node.js 22 or later"
git clone @repo@.git && cd hunt-agents
npm ci && npm run build
node scripts/release.mjs --check
```

GitHub also builds every version itself and signs the result. With the GitHub command line tool, this shows which version of the code a file was built from:

```bash title="Ask GitHub which code a file was built from"
gh attestation verify hunt-agents-docs.html --repo @slug@
```

## Run a copy of your own

You don't need ours. Put the file on a web address that you control, with the [four headers it needs](@repo@/blob/main/SECURITY.md#if-you-host-it). Then nobody else can change what your team opens. To do that in your own Azure subscription, copy the repository to your account and run [scripts/azure.sh](@repo@/blob/main/scripts/azure.sh). To use it on one computer, open the file in a browser.

## What this doesn't prove

- **Open code isn't an audit.** Nobody independent has reviewed it yet.
- **It hasn't run against a live tenant.** [What was tested, and what wasn't](#/limits) says how each part was tested.
- **Code changes.** What you read today can be different tomorrow. Note the commit that you checked, and build that one.
- **Your computer matters too.** An extension in your browser can read the page, whatever the code says.
