# Hunt ARTEX

Stop the AI agents that break into your systems: in Azure and Entra ID, in AWS, in Google Cloud, or in your own Windows domain. In plain words, step by step.

![The containment screen, with one switch for every cut](images/contain.png)

There are three builds, each a single HTML file.

| File | What it is |
| --- | --- |
| `built/hunt-agents-docs.html` | **The playbook.** Five steps: learn how they attack, get ready, find the attacker, stop the attacker, check and recover. A row at the top chooses the place: Azure and Entra ID, AWS, Google Cloud, on-premises or other platforms. Each has attack scenarios, hunts for Sentinel and Defender XDR, detections to import for the three clouds, step-by-step containment, and kill switches. It changes nothing and needs no sign-in |
| `built/hunt-agents-console.html` | **The console.** Everything above, plus a console that signs in to your tenant, runs the hunts, shows what would be cut, cuts it when you approve, checks that it held and writes the report |
| `built/hunt-agents-ai.html` | **The console with an AI guide.** The same console, plus an optional AI that you bring yourself. It reads the results with you, says where to look, fills in indicators and drafts what to cut. It can't change anything |

> **Use it at your own risk.** You, and the organization you act for, are solely responsible for everything you do with it. The authors accept no responsibility and no liability. The console can lock people out and stop production, and not everything can be undone. Read the full disclaimer in the app before you connect a tenant.

Built by a Senior Security Researcher on Microsoft's DART team, as a personal project to help the security community. It isn't published, reviewed or endorsed by Microsoft, and Microsoft and its incident response team aren't responsible for it.

## Try it in a minute

Open the [live console](https://huntartex.com/) and press **Practice on a made-up company first**. Nothing leaves the page. New to all this? The site has a page for you, **New here? Start with this**, and another one that explains the words. The [playbook alone](https://huntartex.com/playbook/) is there too, or download a file from [`built/`](built) and open it on your computer.

The live site is made from this repository. After every push to `main`, GitHub checks that it serves the files in `built/`, byte for byte.

## Connect your tenant

1. **Open the [live console](https://huntartex.com/) and press Sign in.** You can also use [a copy on your own computer](#a-copy-on-your-own-computer), or [put one on the web](#put-it-on-the-web) for a team or a phone.
2. **Register it in your tenant.** The page gives you a script for Azure Cloud Shell. It creates an app registration of your own, without a secret, that only you can sign in to. Run it as Cloud Application Administrator or Global Administrator.
3. **Sign in.** Paste the two IDs that the script prints. You sign in on Microsoft's page.

Do this on a quiet day. The start page then tells you which of the main rights your account is missing, and you name your emergency accounts before you need them.

To remove it: `az ad app delete --id <App ID>`. It stays under Deleted applications for 30 days.

### A copy on your own computer

Microsoft has to send you back to a web address after sign-in, and a file on disk has none. Copy `built/hunt-agents-ai.html` into an empty folder as `index.html`, run this in that folder, and open `http://localhost:8400/`.

On a Mac or on Linux:

```bash
python3 -m http.server 8400 --bind 127.0.0.1
```

In PowerShell on Windows, with nothing to install:

```powershell
$s = [Net.HttpListener]::new()
$s.Prefixes.Add('http://localhost:8400/'); $s.Start()
while ($s.IsListening) {
  $c = $s.GetContext()
  $b = [IO.File]::ReadAllBytes("$pwd/index.html")
  $c.Response.ContentType = 'text/html; charset=utf-8'
  $c.Response.OutputStream.Write($b, 0, $b.Length)
  $c.Response.Close()
}
```

## Put it on the web

The console needs a web address of its own before people can sign in from a phone or share it with a team. This puts it on Azure Static Web Apps, on the Free plan, and updates it on every push to `main`. In [Azure Cloud Shell](https://shell.azure.com/bash), run:

```
curl -fsSL https://raw.githubusercontent.com/Min-mohammed/hunt-agents/main/scripts/azure.sh -o azure.sh; bash azure.sh
```

It shows what it will create and asks before it does. For a copy of your own, fork this repository, turn on Actions in the fork, download `scripts/azure.sh` from it, and run `REPO=you/hunt-agents bash azure.sh` in Bash. `/` has everything: it opens on the playbook, with a button to sign in to the console. `/playbook/` is the playbook alone. To host it anywhere else, see [SECURITY.md](SECURITY.md#if-you-host-it).

## Why trust it

- **Read it.** Start with [`src/console/safety.ts`](src/console/safety.ts), which every change has to pass, and [SECURITY.md](SECURITY.md).
- **Check it.** The same code always gives the same file. `npm ci && npm run build && node scripts/release.mjs --check` compares your build with the files in `built/`, and GitHub does the same on every push.
- **Watch it.** Open the browser's network tab. The console talks to Microsoft, and to an AI only if you connect one. The playbook's own pages send feedback when you press a thumb or **Send**, and nothing else.

Nobody independent has audited it yet. The page **Read the code and check it** in the app has the details.

## What it does

1. **Hunt.** 24 hunts for traces that an attacker like this leaves, across Sentinel and Defender XDR. Everyday work shows up in some of them too, so each result says what is often harmless. The rest of the playbook's hunts are there too.
2. **Decide.** Names come out of the results. A page of its own lists every managed identity in the tenant, what a stolen token of it would open, and which ones the hunts saw. Confirm a machine, and the console finds the identities it can ask tokens for. Confirm a person, and it finds the apps they own.
3. **Cut.** It reads what each name can reach and shows every change, the exact request, who will notice, how long it takes and what can't be undone. You approve once. It goes out in the right order.
4. **Prove.** Every cut is read back. A watch repeats that once a minute, and notices new roles, permissions, credentials and attachments.
5. **Report.** A status update for people who don't read logs, tasks with names, a timeline with Microsoft's request IDs, and a case file for the next shift.

| Confirm this | And it can cut |
| --- | --- |
| Person | Account, sessions, Azure roles, vault access, administrator roles, apps they allowed |
| App | Sign-in, Azure roles, vault access, administrator roles, API permissions, secrets, certificates and federated trusts |
| Managed identity | Azure roles, vault access, administrator roles, API permissions and federated trusts. If the identity is a resource of its own (user-assigned), also the virtual machines, scale sets and web apps it is attached to. The console names anything else that uses it, and you detach it there by hand |
| Key vault, storage account | Public network access. For storage also keys, shared-key access and SAS links |
| Virtual machine | Network, run commands left on it, and the machine itself |
| Web app | The app, its slots, password sign-in and publishing passwords |
| The whole tenant | Block sign-ins, sign everyone out, freeze new apps, cut every managed identity, shut out other tenants, stop deletion |

It has no code that deletes a person, an app or a resource, resets a person's password, asks for a secret or runs a script on a machine. It can replace two credentials: the keys of a storage account and the publishing password of a web app. The only things it deletes in Azure are role assignments, federated trusts of managed identities, run commands left on a machine and its own locks. What it can't do, such as replacing the secrets that were read, it lists as tasks that open the right step in the playbook with your names already in the scripts.

## The AI guide

It lives in one build and one folder, [`src/ai/`](src/ai). The other two files don't have a line of it. Delete the folder and it is gone.

![The AI guide next to the results. Each statement has the row behind it](images/ai-guide.png)

The picture shows the practice case with **Just show me**: answers that were written in advance, to try the guide without an AI.

**Bring your own.** Ollama, LM Studio, Hermes or another server on your computer, Azure OpenAI, Anthropic, OpenAI, or a service that speaks the OpenAI format. Without one, the console works as before. To reach a server of your own at another address, build it with `AI_HOSTS="https://ai.example.com" npm run build:ai`.

**What it does**

- Ranks the areas of focus, with the rows that point there, what would prove it wrong, and the tested hunts that settle it.
- Judges results with you: what speaks for the attacker and what against.
- Pulls indicators out of a pasted report, looks them up in your tenant, and puts the ones you tick into every hunt and script.
- Says which managed identities the attacker holds, what their tokens open, and how to shut them.
- Drafts a containment plan, with who will notice and what to leave alone.
- Writes a query when no tested hunt fits. You read it and you run it.
- Answers questions about the case.

**What keeps it honest**

- Code counts, compares and looks up names. The AI only has to judge.
- It has to point to a row for what it says. The console checks that the row, every address, ID and name, and most numbers exist, and marks what doesn't.
- Every suggestion is looked at a second time, without the conversation, by the same model that is told to prove it wrong.
- It gets nine tools. Three read, one runs or proposes the tested hunts, and five put a suggestion on the screen. None of them confirms, unlocks, approves or sends. [SECURITY.md](SECURITY.md#if-you-connect-an-ai) has the details.

There is no agent framework in it. Those bring a terminal, files and the web, and none of that belongs next to logs that an attacker can write into.

**When the AI says no.** The logs of an attack look like an attack.

- **Claude** may decline. The guide then asks the next Claude model that Anthropic allows for it, and says so. If that isn't enough, Anthropic's [Cyber Verification Program](https://support.claude.com/en/articles/14604842) is for people who do incident response, and takes about two days for the first level.
- **Azure OpenAI** has a content filter that can stop a question or an answer. Look at the filter of that deployment, or use another model.
- **A model on your computer** needs room for about 32,000 tokens. The guide tests that before it connects, with a text as long as a real case.

Set this up before you need it.

## The permissions it asks for

All of them are delegated. The console can do only what the signed-in person may do anyway, and the audit log shows that person's name. **Hunt only** asks for the first two rows and nothing else.

| Permission | Why |
| --- | --- |
| Microsoft Graph: `User.Read`, `User.Read.All`, `Directory.Read.All`, `Application.Read.All`, `RoleEligibilitySchedule.Read.Directory`, `Policy.Read.All`, `ThreatHunting.Read.All` | Look up names, roles, permissions and policies. Run hunts |
| Azure Service Management: `user_impersonation`. Log Analytics API: `Data.Read` | Read Azure resources and Sentinel. Azure has only this one permission, so what you may change there is decided by your Azure roles |
| `User.EnableDisableAccount.All`, `User.RevokeSessions.All` | Lock an account, end its sessions |
| `Application.ReadWrite.All`, `AppRoleAssignment.ReadWrite.All`, `DelegatedPermissionGrant.ReadWrite.All` | Disable apps, delete their credentials, remove permissions and put them back |
| `RoleManagement.ReadWrite.Directory` | Remove administrator roles and put them back |
| `Policy.ReadWrite.ConditionalAccess`, `Policy.ReadWrite.Authorization`, `Policy.ReadWrite.CrossTenantAccess` | The tenant-wide switches |

## What was tested, and what wasn't

**None of this has run against a live tenant.** The finished file ran in Chrome and in WebKit against a simulated Microsoft cloud. Every request was compared with Microsoft's published API definitions, and every Microsoft Graph call with the permissions that Microsoft documents for it.

**The scripts for Active Directory, Windows servers and IIS ran on Windows Server 2022**, in a test domain with two domain controllers, 1,600 accounts, a certificate authority, a web server, a child domain and an attacker's machine. The script about trusts had a second forest on the other side. The domain was built again on Windows Server 2025 and on a German Windows Server 2019. [`tests/onprem-tested.json`](tests/onprem-tested.json) holds the fingerprint of every version, and `npm test` fails when a script no longer matches it.

**The scripts for AWS and Google Cloud ran on simulated clouds only**, with Amazon's and Google's own command lines. No real account was used. [`tests/cloud/tested.json`](tests/cloud/tested.json) holds the fingerprints of the versions that passed.

The playbook's page **What was tested, and what wasn't** says how each part was checked and where that stops. Rehearse in a test tenant first.

It works with Microsoft's global cloud. Azure Government and Azure operated by 21Vianet use other addresses and aren't supported.

## Build it yourself

You need Node.js 22 or later.

```
npm ci
npm run build      # dist-docs, dist-console and dist-ai, each with one index.html, and dist-web with a page for every address
npm test           # type check, the console's engine on the practice tenant, and the AI guide against made-up AIs, the DART coverage, the list scripts on a pretend tenant (set PWSH to run those), the on-premises, AWS and Google Cloud scripts against the record of their tests, the tabs, the menu, and what search engines read
npm run release    # build, then put the three files and their checksums in built/
npm run dev        # live reload at http://localhost:8400/
```

| Folder | Holds |
| --- | --- |
| `content/`, `data/` | The playbook's pages, queries and sources. `data/words.yaml` has the explained words, and `data/plain.yaml` the plain names on the kill switch boards |
| `scripts/web.mjs`, `src/seo.ts` | Every page of the playbook at an address of its own, with its text in the HTML, for search engines and links. The site map, titles and descriptions come from here. Your own copy or domain needs its address under `url` in `site.config.json` |
| `inbox/`, `scripts/inbox.sh` | The inbox for feedback: a small Azure function, and the script that sets it up and shows what people sent. Its address stands under `feedback` in `site.config.json`. Without one, the feedback links lead to GitHub |
| `src/menu.ts` | The menu. A new page needs a place in it, and `npm test` says so if it has none |
| `shell/` | The scripts for AWS and Google Cloud, one file each. How to test them is in [`tests/cloud/README.md`](tests/cloud/README.md) |
| `tests/hunts/` | Cases for the hunts, which run on Microsoft's Kusto emulator. How to run them is in [`tests/hunts/README.md`](tests/hunts/README.md) |
| `powershell/` | The scripts for Active Directory, Windows servers and IIS, one file each. The pages show these very files |
| `src/console/` | The console. Start with `safety.ts`, `actions.ts` and `engine.ts` |
| `src/console/ui/` | Its screens |
| `src/ai/` | The optional AI guide. Start with `tools.ts`, `desk.ts` and `rules.ts` |
| `src/` | The playbook's interface |

When a page is compared with its sources again, put `checked: 2027-01-31` into the front matter of that page, or change `checked` in `site.config.json` when all of them were. Corrections that a reader should know about go into `content/58a-changes.md`.

Something wrong or missing? Use **Something wrong here?** at the end of every page, or open an issue. For anything that affects security, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The libraries and fonts inside the build are listed in the app under **Open-source notices**.
