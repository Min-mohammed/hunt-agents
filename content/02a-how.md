---
id: how
path: /playbook/run-a-script
title: "Azure and Entra ID: how to run a script, step by step"
nav: How to run a script
group: Stop the attacker
slot: how
desc: For somebody who has never used Azure. Which window each script belongs in, how to open it, where to paste, and what a good answer looks like.
---

The scripts for Azure and Entra ID need one of two windows. The line **Where to run it** above each script says which one.

| The script is for | It runs in | Do you have to install something? |
| --- | --- | --- |
| **Azure**: machines, vaults, storage, networks, Azure roles | [Azure Cloud Shell](#/how/open-the-command-window), a command window inside Microsoft's website | No |
| **Entra ID**: users, apps, Conditional Access | [PowerShell 7](#/how/scripts-for-users-and-apps) on a clean computer | Yes, once. About ten minutes |
| **Mail, SharePoint, Teams** | [PowerShell 7](#/how/scripts-for-mail-files-and-teams) with a module of its own | Yes, once |
| **A search** in the logs | [A page in the Defender portal or the Azure portal](#/how/run-a-search) | No |

You also need an administrator's sign-in. [Set up your access and tools](#/prepare/roles-you-need) says which role each task takes. If you're in the middle of an attack and nobody here has one, call the person or the company that runs your Microsoft 365.

<!-- only: console -->
> [!TIP]
> You'd rather click than paste? Select **Sign in** at the top of this screen. That opens the console, where you choose what to stop, without a command window. You can practice on a made-up company first.

<!-- /only -->
## Open the command window

For the **Azure** scripts. Work on a clean computer, with an account that the attacker never touched.

1. **Open [Cloud Shell in Bash](https://portal.azure.com/?feature.azureconsole.shell=bash#cloudshell)** and sign in.[^run-az-links] In the Azure portal it's also the icon with `>_` in the bar at the top.
2. **Answer its questions**, the first time. Choose **Bash**, then **No storage account required**, then your subscription, and **Apply**.[^run-az-first]
3. **Wait** until a line ends with `$`. If it starts with `PS`, select **Switch to Bash** in the bar of the window.[^run-az-window]
4. **Choose the subscription.** That's the part of Azure where the attacked things are:

```azurecli risk=readonly title="Choose the subscription, and look where you are"
az account set --subscription "{{SUB_ID}}"
az account show --query "{user:user.name, tenant:tenantId, subscription:name}" -o table
```

**It doesn't start?** Your subscription may not know Cloud Shell yet. In the portal, open **Subscriptions**, your subscription, **Resource providers**, search for `Microsoft.CloudShell`, and select **Register**.[^run-az-first]

You're signed in already, because the window uses your sign-in to the portal. If a script complains about a token or its audience, type `az login --use-device-code`, open the address that it shows, and enter the code.[^run-az-limits]

A few scripts say **set to PowerShell**. That's the same window: select **Switch to PowerShell**, and the line starts with `PS`.

> [!IMPORTANT]
> With **No storage account required**, your files are gone soon after you close the window.[^run-az-first] Many scripts save a file that you need for the way back. So [download the files](#/how/keep-the-files-and-undo) before you close it. Cloud Shell also stops after 20 minutes in which nobody types.[^run-az-limits]

## Fill in, copy and paste

1. **Fill in** your [incident details](#params), once. Below each field stands where to find the value. A script shows what is missing with a dashed line around it.
2. **Replace names in angle brackets**, such as `<nsg-name>`, with your own. The brackets go away too. Do that in Notepad, or in TextEdit on a Mac with **Format**, **Make Plain Text**. Never use Word, because it changes the quotation marks.
3. **Look at the label** on the script. **Read only** changes nothing. With every other label, the script acts as soon as you press Enter, unless its first lines have a switch for a practice run.
4. **Copy all of it** with the button in the script's top right corner.
5. **Click into the window and paste** with Ctrl+V, or Cmd+V on a Mac. Then press Enter. If PowerShell shows `>>` and waits, press Enter once more.

## Scripts for users and apps

These scripts talk to **Entra ID**, the sign-in for Microsoft 365 and Azure. They need PowerShell 7 and Microsoft's modules for it. Use your own clean computer if you can: nothing closes the window there after 20 minutes, and your files stay.

#### [On your computer](#tab/own)

1. **Get PowerShell 7.** On Windows, open the Start menu, type `terminal`, open it, and run `winget install --id Microsoft.PowerShell --source winget`.[^run-ps7] For a Mac or Linux, follow [Microsoft's page](https://learn.microsoft.com/en-us/powershell/scripting/install/installing-powershell).
2. **Open it.** On Windows it's called **PowerShell 7** in the Start menu, and it's black. The blue one, **Windows PowerShell**, is the wrong one. Elsewhere, type `pwsh` in a terminal.
3. **Install the modules**, once. This takes a few minutes:

```powershell risk=reversible title="Install what the scripts for Entra ID use"
Install-Module -Scope CurrentUser -Repository PSGallery -Force -Name Microsoft.Graph.Authentication, Microsoft.Graph.Applications, Microsoft.Graph.Groups, Microsoft.Graph.Users, Microsoft.Graph.Users.Actions, Microsoft.Graph.Identity.DirectoryManagement, Microsoft.Graph.Identity.Governance, Microsoft.Graph.Identity.SignIns
```

4. **Make a folder and go there**, because the scripts save their files where the window is: `mkdir ir` and then `cd ir`.
5. **Sign in** with [the block that starts with `$scopes`](#/prepare/connect). A browser window asks for your account, and then for permissions. An administrator has to approve them.

If a script is refused with a text about the **execution policy**, run `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser`.[^run-graph]

#### [In the browser](#tab/browser)

This works without installing anything on your computer. Use it when you have no clean computer that you may install on.

1. **Open [Cloud Shell in PowerShell](https://portal.azure.com/?feature.azureconsole.shell=pwsh#cloudshell).** The line has to start with `PS`.
2. **Add the one module that is missing there.** Cloud Shell brings the others.[^run-az-tools] Without storage, you do this again in every new session:

```powershell risk=reversible title="In Cloud Shell: add the module for users"
$v = (Get-Module Microsoft.Graph.Authentication -ListAvailable | Sort-Object Version -Descending)[0].Version
Install-Module Microsoft.Graph.Users -RequiredVersion $v -Scope CurrentUser -Force
```

3. **Sign in** with [the block that starts with `$scopes`](#/prepare/connect), and write ` -UseDeviceCode` at the end of its line with `Connect-MgGraph`.[^run-device] It shows an address and a code. Open the address in another tab and enter the code.

If the sign-in is refused, your company may block sign-ins with a code. [One of the emergency rules](#/policies) does that too. Then use your own computer.

Cloud Shell stops after 20 minutes in which nobody types.[^run-az-limits] Scripts that go through every user can take longer in a big company, so run those on a computer.

---

Is it the right tenant? `Get-MgContext` shows your account and the tenant's number.

## Scripts for mail, files and Teams

Three scripts of [the sweep](#/sweep) need modules of their own, in PowerShell 7 on your computer. Install the one that you need, once:

```powershell risk=reversible title="Exchange Online and Purview, or Teams"
Install-Module ExchangeOnlineManagement -Scope CurrentUser
Install-Module MicrosoftTeams -Scope CurrentUser
```

SharePoint's module was made for the older PowerShell. In PowerShell 7 it only works on Windows, and you load it in a special way in every new window:[^run-spo]

```powershell risk=reversible title="SharePoint and OneDrive, on Windows"
Install-Module Microsoft.Online.SharePoint.PowerShell -Scope CurrentUser
Import-Module Microsoft.Online.SharePoint.PowerShell -UseWindowsPowerShell
```

If it asks whether you trust the PSGallery, answer `Y`. That's Microsoft's own place for modules.

## Read the answer

| It says | That means | Do this |
| --- | --- | --- |
| Nothing at all | Many commands say nothing when they worked | Run the check that the page gives below the script |
| `STOPPED` | Something isn't right yet. The rest of the line says what | Correct it, and paste all of it again |
| `FAILED` | One thing didn't work, and the others did | Read which one, and do it again or by hand |
| `AuthorizationFailed`, `Forbidden`, `Insufficient privileges` | Your account may not do this | Get [the right role](#/prepare/roles-you-need) |
| `ResourceNotFound`, `ResourceGroupNotFound` | A name is wrong, or it's in another subscription | Check your incident details |
| `not recognized`, `command not found` | The wrong window, or a module is missing | Look at **Where to run it** above the script |

## Keep the files, and undo

Scripts that change something save how it was first, in a file. The page's part about undo needs that file.

- **See your files:** type `ls` and press Enter.
- **Take a copy from Cloud Shell:** choose **Manage files**, then **Download**, and type the folder and the name, such as `/home/ana/before.json`.[^run-az-window] `pwd` shows which folder you're in. On your own computer, they're in the folder that you made.
- **Undo:** every page that cuts something says how, below the script or at its end.

Put the copies somewhere outside the attacked tenant.

## Talk to a Kubernetes cluster

Lines that begin with `kubectl` give orders to a cluster (AKS). Cloud Shell has the program. Tell it which cluster:

```azurecli risk=readonly title="Connect Cloud Shell to a cluster"
az aks get-credentials --resource-group "{{RG}}" --name "{{AKS}}"
kubectl get nodes
```

The second line should list machines. If nothing answers, the cluster may only let certain addresses in, and Cloud Shell isn't one of them. Then use a computer that is.

## Talk to a database

For **Azure SQL Database**, open the database in the Azure portal and select **Query editor**. Sign in as the server's administrator, paste, and select **Run**. If it says that your address isn't allowed, it offers to add it.[^run-sql]

An editor talks to one database only. When a script says **every database**, open each one in turn. For `master`, use SQL Server Management Studio on a Windows computer: connect to `<server>.database.windows.net`, and choose `master` in the list above the text.

For a database on a server of your own, see [the on-premises page](#/onprem-how/a-database).

## Run a search

A [hunt](#/hunts) is a search in your logs. It changes nothing, so you can't break anything with it. Two tabs above each search say which product it's for.

| The tab says | Open | Then |
| --- | --- | --- |
| **Defender XDR** | [security.microsoft.com](https://security.microsoft.com/) | **Investigation & response**, **Hunting**, **Advanced hunting** |
| **Microsoft Sentinel** | The same page, if your Sentinel is connected to it. Otherwise [portal.azure.com](https://portal.azure.com/), **Microsoft Sentinel**, your workspace, **Logs** | In **Logs**, switch from Simple to **KQL mode** |

Paste the search into the empty field. Set the time above it to at least as long as the search asks for, and run it. After 31 March 2027, Sentinel is in the Defender portal only.[^run-sentinel]

- **Rows came back?** Read **A real hit** and **Often harmless** below the search before you act.
- **No rows?** That's good news only if the log is there. `Failed to resolve table` means that you don't collect it.

Searches that begin with `resources` look at what exists in Azure right now. Type `resource graph` in the portal's search box, open **Resource Graph Explorer**, paste, and select **Run query**.[^run-arg]
