# Hunt ARTEX

Stop the AI agents that break into your systems: in Azure and Entra ID, in AWS, in Google Cloud, or in your own Windows domain. In plain words, step by step.

This is guidance. You read a step, copy the command and run it yourself. There is nothing to sign in to, and the site changes nothing in your systems.

It has five steps: learn how they attack, get ready, find the attacker, stop the attacker, check and recover. A row at the top chooses the place: Azure and Entra ID, AWS, Google Cloud, on-premises or other platforms. Each has attack scenarios, hunts for Sentinel and Defender XDR, detections to import for the three clouds, step-by-step containment, and kill switches.

> **Use it at your own risk.** You, and the organization you act for, are solely responsible for everything you do with it. The authors accept no responsibility and no liability. Many of the scripts lock people out or stop production, and not everything can be undone. Read the [full disclaimer](https://huntartex.com/reference/disclaimer/) first.

Built by a Senior Security Researcher, as a personal project to help the security community. It isn't published, reviewed or endorsed by Microsoft, and Microsoft isn't responsible for it.

## Read it

Open [huntartex.com](https://huntartex.com/). New to all this? The site has a page for you, **New here? Start with this**, and another one that explains the words. The [whole playbook in one file](https://huntartex.com/playbook/) is there too, or download [`built/hunt-agents-docs.html`](built/hunt-agents-docs.html) and open it on your computer. It works without a network.

The live site is made from this repository. After every push to `main`, GitHub checks that it serves what was built, byte for byte.

## Put it on the web

This puts a copy on Azure Static Web Apps, on the Free plan, and updates it on every push to `main`. In [Azure Cloud Shell](https://shell.azure.com/bash), run:

```
curl -fsSL https://raw.githubusercontent.com/Min-mohammed/hunt-agents/main/scripts/azure.sh -o azure.sh; bash azure.sh
```

It shows what it will create and asks before it does. For a copy of your own, fork this repository, turn on Actions in the fork, download `scripts/azure.sh` from it, and run `REPO=you/hunt-agents bash azure.sh` in Bash. `/playbook/` is the whole playbook in one file. To host it anywhere else, see [SECURITY.md](SECURITY.md#if-you-host-it).

## Why trust it

- **Read it.** The scripts are plain files in [`powershell/`](powershell) and [`shell/`](shell), and the pages show those very files.
- **Check it.** The same code always gives the same file. `npm ci && npm run build      # dist-docs with the playbook in one file, and dist-web with a page for every address
- **Watch it.** Open the browser's network tab. The pages send feedback when you press a thumb or **Send**, and nothing else.

Nobody independent has audited it yet. The page **Read the code and check it** on the site has the details.

## What was tested, and what wasn't

**None of this has run against a live tenant.** The scripts for Azure and Entra ID ran against simulated ones, and their requests were compared with Microsoft's published API definitions.

**The scripts for Active Directory, Windows servers and IIS ran on Windows Server 2022**, in a test domain with two domain controllers, 1,600 accounts, a certificate authority, a web server, a child domain and an attacker's machine. The script about trusts had a second forest on the other side. The domain was built again on Windows Server 2025 and on a German Windows Server 2019. [`tests/onprem-tested.json`](tests/onprem-tested.json) holds the fingerprint of every version, and `npm test` fails when a script no longer matches it.

**The scripts for AWS and Google Cloud ran on simulated clouds only**, with Amazon's and Google's own command lines. No real account was used. [`tests/cloud/tested.json`](tests/cloud/tested.json) holds the fingerprints of the versions that passed.

The playbook's page **What was tested, and what wasn't** says how each part was checked and where that stops. Rehearse in a test tenant first.

## Build it yourself

You need Node.js 22 or later.

```
npm ci
npm run build      # dist-docs with the playbook in one file, and dist-web with a page for every address
npm test           # type check, the steps of Microsoft's own guidance, the list scripts on a pretend tenant (set PWSH to run those), the on-premises, AWS and Google Cloud scripts against the record of their tests, the tabs, the menu, what search engines read, and the code that isn't on the site
npm run release    # build, then put the file and its checksum in built/
npm run dev        # live reload at http://localhost:8400/
```

| Folder | Holds |
| --- | --- |
| `content/`, `data/` | The playbook's pages, queries and sources. `data/words.yaml` has the glossary. Names of pages, switches and hunts are the real technical terms. A name that changes goes into `also`, so that the search still knows it |
| `scripts/web.mjs`, `src/seo.ts` | Every page of the playbook at an address of its own, with its text in the HTML, for search engines and links. The site map, titles and descriptions come from here. Your own copy or domain needs its address under `url` in `site.config.json` |
| `inbox/`, `scripts/inbox.sh` | The inbox for feedback: a small Azure function, and the script that sets it up and shows what people sent. Its address stands under `feedback` in `site.config.json`. Without one, the feedback links lead to GitHub |
| `src/menu.ts` | The menu: one list of at most eight lines for each step. Attacks, switches and hunts are one line each, and the page behind it lists them. A new page needs a place in it, and `npm test` says so if it has none |
| `shell/` | The scripts for AWS and Google Cloud, one file each. How to test them is in [`tests/cloud/README.md`](tests/cloud/README.md) |
| `scripts/iocs/`, `data/iocs.json` | The published indicators. `collect.py` puts them together from clones of the public collections, `by-hand.csv` holds what was read on a page, and `checked.csv` what was compared with its original. [`tests/iocs/run.py`](tests/iocs/run.py) runs the KQL of that page on the emulator |
| `tests/hunts/` | Cases for the hunts, which run on Microsoft's Kusto emulator. How to run them is in [`tests/hunts/README.md`](tests/hunts/README.md) |
| `powershell/` | The scripts for Active Directory, Windows servers and IIS, one file each. The pages show these very files |
| `src/console/`, `src/ai/` | Not part of the site. `npm test` still checks them |
| `src/` | The playbook's interface |

When a page is compared with its sources again, put `checked: 2027-01-31` into the front matter of that page, or change `checked` in `site.config.json` when all of them were. Corrections that a reader should know about go into `content/58a-changes.md`.

Something wrong or missing? Use **Something wrong here?** at the end of every page, or open an issue. For anything that affects security, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The libraries and fonts inside the build are listed on the site under **Open-source notices**.
