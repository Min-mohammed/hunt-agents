---
id: onprem-products
path: /on-premises/products
title: Attacks by on-premises product
nav: Attacks by product
group: Learn how they attack
env: onprem
slot: products
desc: Pick a product in your own data center. See how ARTEX gets in, what it leaves in the logs, and how to stop it.
---

Pick the product. You get each way in, what it leaves behind, and links to the walkthrough, the hunt and the containment.

Each way in starts with a label:

- **Reported.** A named source saw ARTEX do this to a victim.
- **Reported in part.** They saw some of it. The text says which part.
- **Lab only.** The public lab run shows it.[^mizan2] No victim is known.
- **Not reported.** The product allows it, and no public case is known.

The text is there to recognise an attack, not to run one.

```products
groups:
  - name: Active Directory
    items:
      - prod: Active Directory accounts
        icon: user
        want: "A second password, better than the first. Any account in the domain may ask for what's needed to guess one."
        paths:
          - t: Kerberoasting
            how: "**Reported.** Any user may ask for a ticket to any service. Part of the ticket is locked with the service account's password, so the attacker guesses that password on their own computer. No failed sign-in ever shows. Google saw scripts for this run across several domains, and the FBI lists it.[^gtig][^fbi][^kerberoast]"
            see: "Event 4769 on a domain controller: one account, many service names, within minutes. Don't look for weak encryption only. In the lab run the tickets used AES.[^mizan2]"
            mitre: [T1558.003, T1087.002]
            scenario: os1
            hunts: [onprem-roast]
          - t: Accounts that need no pre-authentication
            how: "**Reported in part.** An old setting lets anybody ask for a reply locked with the user's password, without knowing it.[^asrep] Google saw the agent check user names without pre-authentication.[^gtig] The lab run shows such a reply being collected.[^mizan2]"
            see: "Event 4768 with pre-authentication type 0."
            mitre: [T1558.004]
            scenario: os1
            hunts: [onprem-roast]
          - t: Reading the whole directory
            how: "**Reported.** More than 110,000 objects and the list of Domain Admins, sent out to a web address that kept changing.[^gtig]"
            see: "Defender for Identity records the questions. Without it, a domain controller says little by default."
            mitre: [T1087.002, T1069.002]
            scenario: os1
            hunts: [onprem-roast, onprem-laps]
        contain: os1
      - prod: Domain controllers
        icon: server
        want: "Every password hash of the domain, and the krbtgt key that signs all tickets."
        paths:
          - t: DCSync
            how: "**Reported.** An account with the right to replicate asks a controller for its passwords, as another controller would. Nothing is installed. Google saw it take the krbtgt key, the sync account and the controllers' own hashes.[^gtig]"
            see: "Event 4662 with the replication rights, from an account that isn't a controller."
            mitre: [T1003.006]
            scenario: os1
            hunts: [dcsync, forged-ticket]
          - t: Stolen tickets and hashes
            how: "**Reported.** Google saw tries with tickets, hashes, WinRM and Kerberos relay. They ran into limits on Windows service accounts. Then endpoint protection blocked them, and defenders cut off the server.[^gtig]"
            see: "A network sign-in on the controller from a machine that never does that, then a program started from afar."
            mitre: [T1550.002, T1550.003, T1021.006]
            scenario: os1
            hunts: [dc-remote-exec, ad-admin-added]
          - t: Through Azure, if the controller is a virtual machine there
            how: "**Lab only.** Run Command gives SYSTEM on the controller to whoever has the right role in Azure.[^mizan2]"
            see: "A Run Command in the Azure activity log against a controller."
            mitre: [T1651, T1003.003]
            scenario: s15
            hunts: [run-endpoint, dcsync]
        contain: d10
      - prod: Certificate Services (AD CS)
        icon: finger
        want: "A certificate that says administrator. It keeps working after the password is changed."
        paths:
          - t: A template that lets you choose the name
            how: "**Reported in part.** Google saw the agent list templates and check which ones allow sign-in.[^gtig] The lab run shows the rest: an ordinary service account asked for a certificate in the administrator's name and got it.[^mizan2] Microsoft calls this weakness ESC1.[^esc1]"
            see: "Event 4887 on the authority names who asked. The name in the certificate isn't always in it,[^cs-esc1] so [read the authority's database](#/d6/abuse) too. Then event 4768 with pre-authentication type 16."
            mitre: [T1649]
            scenario: os2
            hunts: [certs]
        contain: d6
      - prod: LAPS and delegation
        icon: id
        want: "Administrator rights on one more server, without breaking anything."
        paths:
          - t: Reading the local administrator passwords
            how: "**Reported.** LAPS keeps each machine's password in the directory. Whoever has the right to read it, has the machine. CrowdStrike saw it, and the FBI's notice lists it too.[^vapor][^fbi]"
            see: "A question to the directory that names the LAPS fields."
            mitre: [T1555]
            scenario: os3
            hunts: [onprem-laps]
          - t: Resource-based delegation
            how: "**Reported.** A computer's own record says who may act for others on it. Whoever can write to that record puts an account of theirs in it, then arrives as an administrator. CrowdStrike and the FBI.[^vapor][^fbi][^rbcd]"
            see: "Event 5136 for `msDS-AllowedToActOnBehalfOfOtherIdentity`, often just after event 4741, a new computer account."
            mitre: [T1134.001]
            scenario: os3
            hunts: [onprem-delegation]
        contain: os3
      - prod: Group Policy
        icon: gear
        want: "Old passwords in policy files. And a way to run a program on every machine."
        paths:
          - t: Passwords in preference files
            how: "**Reported in part.** Old policies could set a local password, and wrote it into a file that every account in the domain can read. The key to it has been public for years. The FBI lists the technique, and describes no case.[^fbi]"
            see: "Many files opened under SYSVOL by one account. That is hard to tell from normal traffic, and no hunt here looks for it. [List the files with a password in them](#/os5/list) instead."
            mitre: [T1552.006]
            scenario: os5
            hunts: []
          - t: A policy that runs a program everywhere
            how: "**Not reported.** Whoever may edit a policy can give every machine a task."
            see: "A changed policy outside your change calendar."
            mitre: [T1484.001]
            scenario: os5
            hunts: [gpo-change]
        contain: d5
      - prod: Entra Connect and AD FS
        icon: cloud
        want: "The bridge to your cloud: the sync account, or the key that signs cloud sign-ins."
        paths:
          - t: The sync account
            how: "**Reported.** Google saw DCSync take the credentials of the account that syncs to the cloud.[^gtig]"
            see: "The sync account signing in from a machine that isn't the sync server."
            mitre: [T1003.006, T1078.004]
            scenario: s15
            hunts: [sync-account]
          - t: The federation server
            how: "**Reported in part.** Google saw commands run against a federation server.[^gtig] It doesn't say that the signing key was taken."
            see: "Cloud sign-ins with a federated token that the server never logged."
            mitre: [T1606.002]
            scenario: s15
            hunts: [trust-changes]
        contain: d7
  - name: Servers and applications
    items:
      - prod: Windows web servers (IIS)
        icon: web
        want: "Commands on the server, then its machine keys and passwords."
        paths:
          - t: Flaws fixed in December 2026
            how: "**Reported.** One request runs a command. Many of the first attacks used ARTEX, and a worm followed.[^ms-iis]"
            see: "`w3wp.exe` starts a compiler, then a command shell."
            mitre: [T1190, T1059.003]
            scenario: s21
            hunts: [iis-exposed, iis-compile, machinekey-read]
          - t: A web shell
            how: "**Reported.** Microsoft saw web shells with names that count up, and web server processes that start shells.[^ms-artex]"
            see: "A new script in a web folder, then a command shell under the web server."
            mitre: [T1505.003]
            scenario: s18
            hunts: [webshell-write, webshell-numbered, webshell-exec]
        contain: x3
      - prod: Databases
        icon: db
        want: "Password tables. Then a file on the web server, written by the database."
        paths:
          - t: SQL injection and a log file that is a web page
            how: "**Reported.** On a Linux web server the agent told MySQL to write its log into the web folder, then put code in the log. Google counted 240 log events.[^gtig] The FBI lists it too.[^fbi]"
            see: "The setting `general_log_file` changes to a path under the web site."
            mitre: [T1190, T1505.003]
            scenario: s19
            hunts: [db-shell, webshell-exec]
        contain: s19
      - prod: "Help desk, wiki and ticket systems"
        icon: app
        want: "A session, then root, then the systems beside it. These servers hold mail passwords and access to other tools."
        paths:
          - t: Two unknown flaws in a row
            how: "**Reported.** DIVD's own help desk. An administrator signed in, and 1.3 seconds later their session was in other hands. About 45 minutes after the attacker first used that session, they were root. DIVD says that they likely used ARTEX.[^divd-report]"
            see: "The application starts a shell. Then a new service, a timed job, or a network card that listens to everything."
            mitre: [T1190, T1068, T1557.002]
            scenario: os4
            hunts: [onprem-app]
        contain: os4
      - prod: Exchange and other mail servers
        icon: mail
        want: "Every mailbox, and the passwords and VPN files that people sent each other."
        paths:
          - t: A forged administrator token
            how: "**Reported.** At a Greek government body the operator gave the agent an export of the mail server's directory from 2022. The keys in it still worked, so it could sign its own administrator token. New signing keys end this. Changing passwords doesn't.[^vapor]"
            see: "An administrator who opens mailboxes without having signed in."
            mitre: [T1606, T1114.002]
            hunts: []
          - t: Looking for Exchange on the inside
            how: "**Reported in part.** Google saw the agent search the network for Exchange servers.[^gtig] It doesn't say that it got in."
            see: "One machine that connects to many servers on port 443 within seconds. No hunt here looks for it."
            mitre: [T1046]
            scenario: s21
            hunts: []
        contain: x3
  - name: Files and machines
    items:
      - prod: File servers
        icon: file
        want: "Whole folders, and the password files in them."
        paths:
          - t: Copying a share
            how: "**Lab only.** Ninety files from the Treasury share in one go, with a tool that Windows has built in. A cluster's administrator file lay on a share too.[^mizan2]"
            see: "Event 5140 from one account on many servers, or `robocopy` to a temporary folder."
            mitre: [T1039, T1074.001]
            scenario: os5
            hunts: [onprem-shares]
        contain: os5
      - prod: Windows workstations and servers
        icon: laptop
        want: "The passwords that Windows remembers for its users."
        paths:
          - t: Saved passwords and copied registry files
            how: "**Lab only.** One workstation held six saved remote desktop entries, for three servers. The agent got one administrator's password out of them, and minutes later that password signed in to Entra ID.[^mizan2]"
            see: "`reg save` with SAM or SECURITY, or `rundll32` with `comsvcs`."
            mitre: [T1003.002, T1555.004]
            scenario: os5
            hunts: [onprem-shares]
          - t: Names asked on the local network
            how: "**Reported in part.** A machine that can't find a name asks everybody nearby. The attacker answers, and passes the sign-in on to a server. The FBI lists the technique, and describes no case.[^fbi]"
            see: "A server signs in at another server with the wrong address. There is no good hunt for it. Switch the old name protocols off, and require SMB signing.[^smb-sign] That protects file sharing only. Domain controllers need LDAP signing and channel binding as well,[^ldap-cbt] and the web pages of a certificate authority need Extended Protection.[^fbi]"
            mitre: [T1557.001]
            hunts: []
        contain: x2
      - prod: Linux servers
        icon: terminal
        want: "The password file, SSH keys, and a quiet place to stay."
        paths:
          - t: SSH with captured credentials
            how: "**Reported.** Microsoft saw it move over SSH with credentials it had captured, and read `/etc/shadow`.[^ms-artex]"
            see: "An SSH sign-in from a server that never does that. For services and timed jobs, look on the server itself, with [scenario 20](#/s20/hosts)."
            mitre: [T1021.004, T1003.008]
            scenario: s20
            hunts: [tunnel-tools]
        contain: x2
```

## Elsewhere on this site

[Hypervisors](#/xs5), [VPN](#/xs4), [Okta](#/xs2), [GitHub](#/xs1) and [Kubernetes](#/xs3) are under **Other**. The [cloud side of your domain](#/s15) is under Azure and here.
