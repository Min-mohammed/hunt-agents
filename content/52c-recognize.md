---
id: recognize
path: /playbook/recognize-artex
title: How to recognize ARTEX in your logs
nav: How to recognize ARTEX
group: Find the attacker
env: [azure, aws, gcp, onprem, other]
checked: 2026-12-31
desc: The names it goes by, the habits it can't hide, and searches for Splunk, Elastic, Sigma and plain log files, for everybody who doesn't use Microsoft's tools.
---

Hunting ARTEX works in two ways. Its **names** are quick to search for, and a hit is nearly certain. But an attacker can change them. Its **habits** are harder to search for and harder to hide. Start with the names. For addresses, file hashes and domains, see the [list of published indicators](#/iocs). **You'd rather have it done for you?** The [first check](#/check) is a script for each system, with nothing to fill in.

## The names it goes by

Every program that calls a website says what it is, in a line called the user agent. ARTEX often says its own name there, or puts it into the names of accounts, files and sessions.

| Look for | Where it was seen | How sure |
| --- | --- | --- |
| `artex-enrich/`, `norma/` | In visits to websites. ARTEX sends them by itself unless somebody changes it[^ms-artex] | High for the first. Other programs built on the same library also say `norma/`[^q-td-iocs] |
| `artex/1.0`, `artx/1.0`, `artex-audit/1.0`, `artex-pentest/1.0`, `artex-readonly/1.0`, `artex-verify/1.0`, `artex-spawn/1`, `ARTEX-worker/1.0` | In attacks on customers of AWS[^aws-artex] | High |
| `artex-i` and a number, such as `artex-i28722` | In attacks on web applications. The number counts the agents' tasks[^q-vulncheck] | High |
| `artex-auth-pentest` | The FBI's example[^q-psa] | High. “Authorized” or “pentest” doesn't mean that you ordered it |
| `ARTeX-authorized-pentest`, `Mozilla/5.0 ARTeX` | In sign-ups on web applications in AWS[^dd-artex] | High |
| `antifox-enrich/`, `scopeweaver` | Copies of ARTEX under another name[^q-elastic] | High |
| `artex` or `artx` at the start of a name | Sessions, roles and other things made in AWS,[^aws-artex] accounts and files on servers[^gtig] | High, unless your company has something with that name |
| `zz`, a number and a word, such as `zz11965_probe` | Files on Windows computers[^q-serdia] | Medium |

Upper and lower case vary, so ignore them in every search.

## The habits it can't hide

| Habit | What you see | Reported by |
| --- | --- | --- |
| It thinks between steps | 1 to 14 requests, about one a second, then a pause of 25 to 31 seconds, again and again | Unit 42[^u42-oct] |
| It asks for something that can't exist | A sign-in as `zz_no_such_user_9f3a`, and a second later one as `admin`. It learns what a refusal looks like | Unit 42[^u42-oct] |
| It numbers its work | File names, accounts, passwords and mail subjects with a number that goes up | Google[^gtig] |
| It checks its own success | Something is written and read again one or two seconds later,[^u42-oct] or a small file is written and deleted in less than half a second[^gtig] | Unit 42, Google |
| It learns from errors | Nearly the same script or request several times, each with the last mistake corrected | Unit 42,[^u42-oct] Google[^gtig] |
| It gets in its own way | Several agents overwrite each other's files | Google[^gtig] |
| It reads the manual first | Your API description or source map is fetched, and seconds later exactly those addresses are called | Unit 42[^u42-oct] |

One of these alone can be chance. Two or three from the same address or account, within the same hour, are worth waking somebody up for.

## Search for the names

All of these only read. They look for the name in the user agent and not in the address of the page, because a shop that sells ceiling coating also has “artex” in its addresses.

> [!NOTE]
> The search for Linux ran on sample logs. The Sigma rule was converted with Sigma's own tools, and the Elastic search was checked with Elastic's own parser. Neither of them, nor the one for Splunk, has run in a live system. Try one day first.

### Splunk

Set the time range to the last 90 days, and the index to the one with your web logs. If your logs call the user agent something else, add that name to the first line with `coalesce`.

```text title="Splunk: visitors that call themselves ARTEX" risk=readonly
index=* (artex* OR artx* OR antifox* OR scopeweaver* OR "norma/" OR "spa-api-recon")
| eval agent=lower(coalesce(http_user_agent, user_agent, userAgent, useragent, cs_User_Agent))
| where match(agent, "(^|[^a-z0-9])(artex|artx|antifox|scopeweaver)|^norma/[0-9]|spa-api-recon")
| eval visitor=coalesce(src_ip, src, clientip, sourceIPAddress, c_ip)
| stats count min(_time) as first max(_time) as last by index sourcetype visitor agent
| convert ctime(first) ctime(last)
| sort - count
```

### Elastic

Elastic has a rule of its own for these names, “Potential Agentic Offensive Frameworks User Agent”.[^q-elastic] Switch it on for the future. To look back, paste this into **Discover**, in ES|QL mode. If it says `Unknown index`, use the name of your own logs in the first line.

```text title="Elastic (ES|QL): visitors that call themselves ARTEX" risk=readonly
FROM logs-*
| WHERE @timestamp > NOW() - 90 days AND user_agent.original IS NOT NULL
| EVAL agent = TO_LOWER(user_agent.original)
| WHERE agent RLIKE "(.*[^a-z0-9])?(artex|artx|antifox|scopeweaver).*" OR agent LIKE "norma/*" OR agent LIKE "*spa-api-recon*"
| STATS requests = COUNT(*), first_seen = MIN(@timestamp), last_seen = MAX(@timestamp) BY source.ip, agent
| SORT last_seen DESC
| LIMIT 200
```

### Sigma, for other systems

Sigma is a common language for such searches. Most systems can import it, or [translate it](https://github.com/SigmaHQ/sigma-cli) into their own.

```yaml title="Sigma: visitors that call themselves ARTEX" risk=readonly
title: Web Request With The Name Of ARTEX Or One Of Its Copies
id: 5d3a5f0e-6c0b-4f0e-9a53-0c1f7f1f2b64
status: experimental
description: The user agent of a web request names ARTEX, AntiFox or ScopeWeaver, or is a default of ARTEX.
references:
  - https://huntartex.com/playbook/recognize-artex/
date: 2026-12-31
tags:
  - attack.reconnaissance
  - attack.t1595
  - attack.initial-access
  - attack.t1190
logsource:
  category: webserver
detection:
  names:
    cs-user-agent|re|i: '(^|[^a-z0-9])(artex|artx|antifox|scopeweaver)'
  defaults:
    cs-user-agent|re|i: '^norma/[0-9]|spa-api-recon'
  condition: names or defaults
falsepositives:
  - A penetration test that you ordered
  - Other programs built on the norma library
level: high
```

### A Linux web server, without any of these

This reads the access logs of nginx and Apache on the server itself, the older compressed ones too. It also points out requests for made-up names, which is one of the habits above. `ANSWERED` counts the requests that the server answered with success, so look at those first.

```bash title="On the Linux web server: visitors that call themselves ARTEX" risk=readonly
sudo find /var/log/nginx /var/log/apache2 /var/log/httpd -type f -name '*access*' -exec zcat -f {} + 2>/dev/null |
awk -F'"' '
  { lines++; agent = tolower($6); asked = tolower($2); why = "" }
  agent ~ /(^|[^a-z0-9])(artex|artx|antifox|scopeweaver)|^norma\/[0-9]|spa-api-recon/ { why = "ARTEX NAME" }
  why == "" && asked ~ /zz[a-z0-9_.-]*(no[_-]such|nonexist)|zzzrandom|not-a-user|nonexistent/ { why = "MADE-UP NAME" }
  why != "" {
    split($1, a, " "); split($3, s, " ")
    who = why "\t" a[1] "\t" $6
    n[who]++; if (s[1] ~ /^2/) good[who]++
  }
  END {
    if (!lines) { print "NO LOGS: found no access logs here, so this says nothing. Are they in another folder?"; exit }
    for (w in n) { found = 1; print w "\trequests " n[w] "\tANSWERED " good[w] + 0 }
    if (!found) print "Nothing found in " lines " lines."
  }' | sort
```

### Windows servers, Azure, AWS and Google Cloud

- **Microsoft Sentinel and Defender XDR:** [published traces of ARTEX in one search](#/hunts/hunt-ioc-sweep), and [visitors that are faster than any person](#/s5/hunt-machine-speed-web).
- **AWS:** [ARTEX by name](#/aws-detections/artex-by-name-in-aws), for Sentinel and for Amazon Athena.
- **Google Cloud:** [ARTEX by name](#/gcp-detections/artex-by-name-in-google-cloud).
- **More rules:** ThreatDefence keeps a large free collection for Splunk, Elastic, Sigma, Suricata and Zeek, which also covers habits.[^td-artex]

## You have a hit

1. **Ask whether somebody ordered a test.** Call them. Don't rely on the word “authorized” in the text.
2. **See whether anything worked.** A line with an error is a knock on the door. A line with success needs a closer look: what did they get, and which account did they use?
3. **Follow the address and the minute.** Look at all your logs for the same address, and for the ten minutes before and after. Most of what these agents do doesn't carry their name.[^q-elastic]
4. **If anything worked, start containing.** The first 15 minutes for [Azure](#/first15), [AWS](#/aws-first15), [Google Cloud](#/gcp-first15) or [your own network](#/onprem-first15).

## You found nothing

That's good, and it proves little. The attacker may have changed the names, or your logs may not go back far enough. ARTEX came out in July 2026. Go on with [the hunts](#/hunts), which look for what it does.
