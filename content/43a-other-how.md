---
id: other-how
path: /other/run-a-script
title: "Other systems: how to run a script, step by step"
nav: How to run a script
group: Stop the attacker
env: other
slot: how
desc: VPN, web servers, backups, hypervisors, GitHub and Okta. Most of it is done by clicking. This says where the few scripts run.
---

Most steps on these pages have no script, because every maker of a firewall or a backup program does it differently. The page says what to look for in that system's own settings. The scripts that there are run in these places:

| The system | Where its scripts run |
| --- | --- |
| A Windows server: RADIUS, a web server, Hyper-V | [Windows PowerShell on that machine](#/onprem-how/open-the-command-window), as administrator |
| A Linux web server | [Bash on that server](#/onprem-how/a-linux-server) |
| VMware | [PowerCLI](#/other-how/a-hypervisor), on a computer that can reach vCenter |
| GitHub | [`gh`, in a Bash window](#/other-how/github) |
| Endpoint protection and Okta | [A search page](#/how/run-a-search) for the logs. The rest is done in the product's own console |

The line **Where to run it** above each script says the same, with every step.

> [!CAUTION]
> On a server that the attacker may control, sign in with that server's own administrator and never as a domain administrator. Whoever controls the machine can steal the sign-in of anybody who uses its screen.

## Fill in, copy and paste

1. **Fill in** your [incident details](#params) on this site. Below each field stands where to find the value.
2. **Replace names in angle brackets**, such as `<vm>`, with your own. The brackets go away too. Do that in Notepad, and never in Word, because it changes the quotation marks.
3. **Look at the first lines.** `$Run = $false` or `$Action = 'look'` is a practice run that changes nothing. If there is neither, look at the label: **Read only** changes nothing, and any other acts at once.
4. **Copy all of it** with the button in the script's top right corner. Paste it into the window and press Enter.

## A hypervisor

A hypervisor is the program that runs your virtual machines.

**Hyper-V** is part of Windows. Go to the host itself and [open Windows PowerShell as administrator](#/onprem-how/open-the-command-window).

**VMware** needs a module, once, in PowerShell 7.4 or later on a clean computer.[^run-powercli] [Get PowerShell 7](#/how/scripts-for-users-and-apps) first if you don't have it.

```powershell risk=reversible title="Install VMware's module"
Install-Module VCF.PowerCLI -Scope CurrentUser
```

If you have the older `VMware.PowerCLI` already, you can use that. Would you rather click? Everything that these few lines do is also in vCenter: open the machine, then **Edit Settings** or **Snapshots**.

## GitHub

The scripts use `gh`, GitHub's own tool. [Azure Cloud Shell](https://portal.azure.com/?feature.azureconsole.shell=bash#cloudshell) has it already.[^run-az-tools] Without Azure, install it from [cli.github.com](https://cli.github.com/). On Windows it needs Bash too, for example Git Bash, and `jq`.

Sign in as an owner of the organization, with an account that the attacker never touched:

```bash risk=reversible title="Sign in to GitHub, with the rights to manage an organization"
gh auth login --scopes admin:org,read:audit_log
gh auth status
```

Choose **GitHub.com**, then **HTTPS**, then the web browser. It shows a code, and the page that opens asks for it. The first right is for changing the organization's settings, the second for reading its audit log.[^run-gh-scopes] When the incident is over, type `gh auth logout`.

You can do most of it by clicking too. [X5](#/x5) says where.
