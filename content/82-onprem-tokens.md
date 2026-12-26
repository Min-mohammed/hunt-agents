---
id: onprem-tokens
path: /on-premises/credentials
title: "On-premises: what ends each stolen credential"
nav: What ends a stolen key or token
group: Stop the attacker
env: onprem
slot: tokens
desc: How long each password, ticket, key and certificate works, what stops a copy that they already have, and what doesn't.
---

Find the thing that was stolen. The third column is the cut that works on the copy the attacker has.

> [!IMPORTANT]
> **The on-premises scripts aren't available yet.** They are still being tested on real Windows servers. Until then, a link to a [switch](#/onprem) such as D1 tells you what to do, but not with which command.

## Passwords and hashes

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Password or hash of a person | Until it's changed | Switch the account off, or reset the password. NTLM accepts the old password for five more minutes by default[^ntlm-old] | Making the person change it at the next sign-in. The attacker may be the one who does |
| Password of a service account | Often for years | Reset it, and replace it wherever the service runs. Better: a group managed service account | Switching off the person who set it up |
| Local administrator password | Until it's changed on each machine | A password of its own for each machine, with Windows LAPS,[^laps] and [D9](#/d9) until then | Anything you do in the domain |
| Password of a machine | 30 days or so, renewed by the machine itself | Reset it on that machine with `Reset-ComputerMachinePassword`. For a controller, [twice](#/d10/t45) | Switching off people |
| Passwords that a machine remembers | The last 10 people who signed in, by default[^ad-cached] | Reset the passwords of those people | Isolating the machine. They're copied already |
| Restore mode password (DSRM) of a controller | Until it's changed | Reset it on each controller with `ntdsutil` | [D1](#/d1). It isn't a domain account |
| Password of a group managed service account | 30 days by default. Forever, if they copied the key behind it[^golden-gmsa] | New accounts, made with a new key | Waiting for the next change |

## Tickets and keys

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Ticket for the day (TGT) | 10 hours, and up to 7 days if it's renewed[^ad-renew] | Switch the account off. After 20 minutes at most it buys nothing new[^kile-20] | A new password alone |
| Ticket for one server | Up to 10 hours[^ad-service-life] | End the sessions on that server, or restart it | Switching the account off. The server doesn't ask |
| krbtgt key (golden ticket) | Until it's changed twice | [D3](#/d3), twice | One reset. Switching off the account that the ticket names |
| Key of one server or service (silver ticket) | Until that password is changed | Reset that account's password, twice. A server or service can keep the previous key and accept it | [D3](#/d3). That's a different key |
| Key that Entra ID uses for the domain | Until it's rotated | `Set-AzureADKerberosServer -RotateServerKey`, see [D3](#/d3/others)[^krb-cloud] | Two resets of the ordinary krbtgt account |
| Key of a trust | Until it's reset on both sides | [D8](#/d8), or end the trust | Switching off your own accounts |

## Certificates and hidden ways in

| Stolen item | Lives for | What kills the stolen copy | What does not |
| --- | --- | --- | --- |
| Certificate of a person or machine | Until its end date, often a year | [D6](#/d6), which refuses all of them. Later, revoke that one | A new password for the person |
| Key of the certificate authority | As long as the authority is trusted | [D6](#/d6), then a new authority | Revoking the certificates you know of |
| Key or certificate written onto an account | Until somebody takes it off | Remove it. [D6](#/d6/mapped) shows how to find them | A new password |
| The right to copy passwords | Until it's taken away | [D1](#/d1). The list finds everyone who has it | Taking them out of Domain Admins |
| An old administrator number in an account's history | As long as the account is on | [D1](#/d1) finds it too | Looking at group members |
| Signing certificate of AD FS | Until it's replaced twice | [Rotate it twice](#/s15/adfs) | Anything in the domain. It signs people in to the cloud |

## Work out your hold

Don't bring anything back while a stolen ticket can still be alive.

| You cut | Wait at least |
| --- | --- |
| One account | 10 hours, or restart the servers that it used |
| The administrators | 10 hours after the last one went off, and until you've read who changed what |
| krbtgt | 10 hours after the second reset. Then the last tickets for single servers have run out too |
| One machine | It doesn't come back. A new one takes its place |

These numbers are the defaults. Yours are in the Default Domain Policy under **Kerberos Policy**.

## Who is stopped by what

| Control | People | Service accounts | Machines | Local accounts | Forged tickets |
| --- | --- | --- | --- | --- | --- |
| Account off | New sign-ins | The service, at its next sign-in | New sign-ins, if you switch off the machine's account | Not affected | Not affected. A forged ticket is always new |
| New password | New sign-ins | The service, until it gets the new one | Not affected | Not affected | Not affected |
| krbtgt reset twice | They sign in again without noticing | The same | The same | Not affected | Stopped |
| Certificate sign-in off | Only those who use one | Only those that use one | Only those that use one | Not affected | Not affected |
| Machine isolated | Not affected elsewhere | Not affected elsewhere | Stopped | Stopped there | Stopped there |
