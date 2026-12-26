---
id: onprem-how
path: /on-premises/run-a-script
title: "On-premises: how to run a script, step by step"
nav: How to run a script
group: Stop the attacker
env: onprem
slot: how
desc: For somebody who has never looked after a Windows domain. Which machine to go to, which window to open, where to paste, and how to undo it.
---

The scripts for your own network run in **Windows PowerShell**, a command window that every Windows computer has. The line **Where to run it** above each script says on which machine.

You need an administrator's account of the domain. If nobody here has one, call the person or the company that looks after your servers.

## Which machine

| The script says | Go to |
| --- | --- |
| **A domain controller** | The server that knows every account and password of the company. Most companies have two or more. Any clean one will do, unless the page names one |
| **Each** or **every** controller | All of them, one after the other |
| **A clean administrator's computer** | A Windows computer that was installed new, with [the Active Directory tools](#/onprem-prepare/work-from-a-clean-machine) |
| **The web server**, **the certificate authority**, **the Connect server**, **the Hyper-V host** | That machine itself |

You don't know which servers are the controllers? On any computer in the domain, open a command window and type this. Each line of the answer that ends with a site's name is one:

```powershell risk=readonly title="Which servers are domain controllers?"
nltest /dclist:$env:USERDNSDOMAIN
```

**Go to the machine's own screen** if you can: in the server room, or through the program that runs your virtual machines (Hyper-V or VMware). Remote Desktop works too, but some switches close it while you're in it.

> [!CAUTION]
> On a server that the attacker may control, sign in with that server's own administrator and never as a domain administrator. Whoever controls the machine can steal the sign-in of anybody who uses its screen.

## Open the command window

1. **Open the Start menu** and type `powershell`.
2. **Right-click Windows PowerShell** and choose **Run as administrator**. Say yes to the question. The window's title begins with **Administrator**.
3. **Not PowerShell 7.** The scripts for your own network refuse it. The right window is blue on most machines, and `$PSVersionTable.PSVersion` shows a 5 at the beginning.
4. **Go to a folder of your own.** Many scripts save a list there, and it is your way back:

```powershell risk=reversible title="Make a folder, and go there"
Set-Location (New-Item -ItemType Directory "$env:USERPROFILE\IR" -Force)
```

The server has no Start menu, only a black window? Type `powershell` in it. If you see a menu with numbers, choose the one that exits to the command line.

Then [check the machine](#/onprem/will-they-work-from-here), once. That script changes nothing. It says what is missing.

## Fill in, copy and paste

1. **Fill in** your [incident details](#params) on this site. Below each field stands where to find the value. If the server has no internet, do it on another computer and [take the scripts along as files](#/onprem/take-the-scripts-with-you).
2. **Look at the first lines of the script.** They hold its settings, and each one says what it means. Change them in Notepad, and never in Word, because it changes the quotation marks.
3. **Copy all of it** with the button in the script's top right corner, from `& {` to the last `}`.
4. **Paste** with Ctrl+V, or click the right mouse button once inside the window. Press Enter. If it shows `>>` and waits, press Enter once more.

### If you brought the scripts as files

Open the window in the folder with the files, and allow them once with `Get-ChildItem *.ps1 | Unblock-File`. Start one by its name, such as `.\onprem-ready.ps1`. Are scripts refused? Then this starts one anyway: `powershell.exe -ExecutionPolicy Bypass -File .\onprem-ready.ps1`

## Practice first, then for real

| In the first lines | The first run | For real | The way back |
| --- | --- | --- | --- |
| `$Run = $false` | Shows what would happen | `$Run = $true` | The page says how |
| `$Action = 'look'` | Shows how it is now | The word in the same line that closes or stops, such as `'stop'` | The word that opens or starts again, or `'undo'` |
| Neither of them | Look at the label. **Read only** changes nothing, any other acts at once | | The page says how |

Change the word, copy all of it, and paste it again.

## Read the answer

| It says | That means | Do this |
| --- | --- | --- |
| Red text with `Use Windows PowerShell` | This is PowerShell 7 | Open the blue one |
| Red text with `Open PowerShell as administrator` | The window has no administrator rights | Close it, and open it with a right-click |
| `Access is denied` | Your account may not do this here | Use an administrator of the domain, or of that machine |
| `not recognized as the name of a cmdlet` | The tool isn't on this machine | Go to the right machine, or [add the tools](#/onprem-prepare/work-from-a-clean-machine) |
| `NOT YET` or `NO ANSWER` | A controller hasn't got the change, or couldn't be asked | Wait some minutes and run it again |
| `FAILED`, `LOCKED` or `NOT READ` | That one thing didn't work | Do it by hand, as the page says |

## A Linux server

Some pages have a script for Linux. It runs in Bash on that server.

1. Open the server's screen, or connect from a clean computer: open **Terminal** and type `ssh NAME@SERVER`, with your account and the server's name or address. Windows has `ssh` too.
2. If the line doesn't end with `$` or `#`, type `bash` and press Enter.
3. Paste the script and press Enter. `sudo` asks for your password. Nothing appears while you type it, and that's normal.

## A database

The scripts in SQL run inside the database's own program, and not in PowerShell or Bash. Sign in as the database's administrator.

| Database | Open | Start the script |
| --- | --- | --- |
| **SQL Server** | **SQL Server Management Studio** on a Windows computer. Connect, then select **New Query** | **Execute** |
| **MySQL** or **MariaDB** | On the server, type `mysql -u root -p`. It asks for the password | Enter |
| **PostgreSQL** | On the server, type `sudo -u postgres psql` | Enter |

They don't understand each other's commands, so take the script for yours. To leave, type `exit` in MySQL and `\q` in PostgreSQL.
