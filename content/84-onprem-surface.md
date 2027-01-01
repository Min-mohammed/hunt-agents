---
id: onprem-surface
path: /on-premises/what-they-compromise
title: "Attack surface: what they go after on-premises"
nav: Attack surface
also: What they go after
group: Learn how they attack
env: onprem
slot: surface
desc: What they take from domains, servers and shared folders, who has seen it happen, and which page cuts it off.
---

Each entry is something that an ARTEX operator was reported to take or try on a victim's own network. Where only the public lab run shows it, the entry says so. A lab isn't a victim.

Starting from a product instead? Go to [Attacks by product](#/onprem-products).

```targets
groups:
  - name: Accounts and passwords
    items:
      - {t: Service accounts, icon: key, take: "Tickets that can be cracked offline into the account's password", who: "Google saw Kerberoasting scripts run across several domains.[^gtig] The FBI lists it too.[^fbi]", s: [os1], life: "Until the password is changed"}
      - {t: Local administrator passwords, icon: server, take: "The password that LAPS keeps in the directory for each machine", who: "CrowdStrike and the FBI.[^vapor][^fbi]", s: [os3], life: "Until the machine makes a new one"}
      - {t: Passwords in Group Policy, icon: file, take: "Old policy files with a password in them, readable by everyone in the domain", who: "The FBI lists the technique, and describes no case.[^fbi]", s: [os5], life: "Until the password is changed. Deleting the file isn't enough"}
      - {t: Passwords saved on a machine, icon: laptop, take: "Credential Manager entries, registry copies and the memory of the sign-in process", who: "The public lab run only.[^mizan2]", s: [os5], life: "Until each one is changed"}
      - {t: Passwords on the wire, icon: net, take: "Password hashes from machines that ask the network for a name, passed on to another server", who: "The FBI lists the technique, and describes no case.[^fbi] At DIVD the attacker abused database traffic without encryption.[^divd-report]", s: [os4], life: "Until the password is changed"}
  - name: The domain itself
    items:
      - {t: Domain controllers, icon: server, take: "Password hashes through DCSync, the krbtgt key among them", who: "Google and the FBI.[^gtig][^fbi]", s: [os1, s15], life: "Until krbtgt is reset twice and every password is changed"}
      - {t: Certificate services, icon: finger, take: "A certificate that says administrator", who: "Google saw the agent check certificate templates.[^gtig] Only the lab run shows a certificate being abused.[^mizan2]", s: [os2], life: "Until it expires, even after a new password"}
      - {t: Delegation on computers, icon: id, take: "The right to act as anyone on one server", who: "CrowdStrike and the FBI.[^vapor][^fbi]", s: [os3], life: "Until the entry is removed"}
      - {t: Directory sync, icon: cloud, take: "The account that copies your domain to Entra ID", who: "Google.[^gtig]", s: [s15], life: "Until its password is changed"}
      - {t: Group managed service accounts, icon: key, take: "A list of them", who: "Google saw the agent list them. It doesn't say that a password was taken.[^gtig]", s: [os1], life: "Changes by itself, unless the root key was taken too"}
  - name: Servers
    items:
      - {t: Web servers, icon: web, take: "Command execution, then the passwords in settings files", who: "Google, Microsoft and the FBI.[^gtig][^ms-artex][^fbi]", s: [s18, s21], life: "Until the server is rebuilt"}
      - {t: Databases, icon: db, take: "Password tables through SQL injection, and a web shell written by the database", who: "Google, Microsoft and the FBI.[^gtig][^ms-artex][^fbi]", s: [s19], life: "Until the login and the setting are gone"}
      - {t: "Help desk, wiki and ticket systems", icon: app, take: "An administrator's session, then root on the server, then the systems next to it", who: "DIVD, about its own network. It says that the attacker likely used ARTEX.[^divd-report]", s: [os4], life: "Until the server is rebuilt"}
      - {t: Linux servers, icon: terminal, take: "The password file, keys, and sign-ins to other machines over SSH", who: "Microsoft.[^ms-artex]", s: [os4, s20], life: "Until keys and passwords are changed"}
  - name: Data
    items:
      - {t: File shares, icon: file, take: "Whole folders, and any password file in them", who: "The public lab run only: 90 files from one share.[^mizan2]", s: [os5], life: "Not recoverable once copied"}
      - {t: Mail servers, icon: mail, take: "Mailboxes, opened with a forged administrator token", who: "CrowdStrike, at a Greek government body.[^vapor] The FBI also lists mailboxes.[^fbi]", s: [], life: "Until the signing key is changed"}
      - {t: Password vaults, icon: vault, take: "The vault itself. The agent searched the network for one", who: "Google saw the agent look for a PasswordState vault.[^gtig] It doesn't say that it got in.", s: [os5], life: "Until each secret is changed"}
```

## How the pieces connect

1. **One ordinary account.** From a web server, a VPN file or a stolen password.
2. **Ask the directory everything.** Any account may read almost all of it. One agent listed more than 110,000 objects.[^gtig]
3. **Turn that into a second account.** A weak service password, a loose certificate template, a delegation entry, a local administrator password.
4. **Repeat** until one of them rules the domain.
5. **Copy every password**, then use them elsewhere, also in the cloud.

Step 3 is where the products differ, and what the five scenarios explain. Step 5 is why [closing off the domain](#/d10) comes before cleaning up.

## What isn't in the public record

- No report shows ARTEX abusing a certificate template at a real victim. The agent looked at the templates.[^gtig]
- No report shows it on a hypervisor. See [Hypervisors](#/xs5).
- Google says its tries to move onto domain controllers with stolen tickets and hashes ran into limits on Windows service accounts. Then endpoint protection blocked them, and defenders cut off the server.[^gtig]
- The lab run was made by a researcher, on machines built for it.[^mizan2] It shows how the tool works, not what happened to somebody.
