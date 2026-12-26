# Do the scripts run on Windows?

This branch isn't part of the site. It runs the site's PowerShell scripts on GitHub's own Windows Server 2022 and 2025, with all updates.
Every push to it starts a run.

- **Microsoft Defender reads every script**, as a file and as pasted text, with all its protections on and 17 rules against attacks set to block.
  Microsoft's own test text has to be blocked first. Otherwise the run says nothing. (`check/on.ps1`, `check/defender.ps1`)
- **Scripts that need no domain really run**, with Defender on: the ones for IIS, the one that closes a machine, the list for a Hyper-V host and the
  list of scenario 20. Defender may not write down anything. (`check/real.ps1`)
- **Web sites whose folder is on another computer**: the scripts for IIS leave it alone, because opening it would sign the administrator in over there.
  They read it only when the file server is named at the top. The security log of the "other" computer says who opened what. (`check/far.ps1`)
- **Services that link servers to the cloud**: they stop and come back, also when Excel changed the saved list, and when a service hangs. An
  attacker's program that calls itself lsass.exe has to be found. (`check/services.ps1`)

The scripts for Active Directory need a domain. They were tested in one of our own, and the site's page
[What was tested, and what wasn't](../main/content/54-limits.md) says how far.

## Try a change before it goes on the site

An untested script never stands here as a finished file. Only the difference does, in `new.diff`, and the run puts it in.

1. In a copy of the main branch with your change: `npm ci && npm run build`.
2. Here: `node tools/texts.mjs <that copy>` writes all scripts into `check/text`. Commit them as they are on the site first, if that is newer.
3. `git diff -- check/text > /tmp/new.diff && git checkout -- check/text && cp /tmp/new.diff new.diff`
4. Commit and push. Both runs have to be green, without a word from Defender.
5. When the change is on the site, run step 2 again and empty `new.diff`.

For one question, write it into `check/quick.ps1` and put `[quick]` into the text of the commit. Then only that file runs, on Windows Server 2022.
