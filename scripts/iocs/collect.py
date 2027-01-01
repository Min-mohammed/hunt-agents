#!/usr/bin/env python3
"""Puts the published indicators of AI agent attacks together: data/iocs.json.

  python3 -I scripts/iocs/collect.py <folder with the clones> [--date 2027-01-01]

The clones (git clone --depth 1) are named <owner>__<repo>; REPOS below lists them. Nothing here opens a website.
What was read by hand on a page without a file is in scripts/iocs/by-hand.csv. What was compared with the original
report, and how, is in scripts/iocs/checked.csv.
"""
import csv, datetime, ipaddress, io, json, pathlib, re, subprocess, sys
from collections import Counter, defaultdict

here = pathlib.Path(__file__).resolve().parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
base = pathlib.Path(args[0])
TODAY = sys.argv[sys.argv.index('--date') + 1] if '--date' in sys.argv else datetime.date.today().isoformat()
out = here.parent.parent / 'data' / 'iocs.json'

REPOS = ['ThreatDefence/agentic-attack-detections', 'CipherCortex/artex-iocs', 'dale-sapalonah/artex-threat-intel', 'terosec/artex-iocs', 'saiedatef/agentic-ioc-audit',
         'Cisco-Talos/IOCs', 'PaloAltoNetworks/Unit42-timely-threat-intel', 'rtkwlf/wolf-tools', 'wiz-sec-public/wiz-research-iocs', 'cisagov/Detection_Rules', 'sophoslabs/IoCs']
def text(repo, file):
    return subprocess.run(['git', '-C', str(base / repo.replace('/', '__')), 'show', f'HEAD:{file}'], capture_output=True, check=True).stdout.decode('utf-8-sig')
def rows(repo, file): return list(csv.DictReader(io.StringIO(text(repo, file))))

# ---------- values ----------
def fang(s):
    return re.sub(r'hxxp', 'http', s.replace('[.]', '.').replace('(.)', '.').replace('[:]', ':').replace('[:/]', ':/').replace('[://]', '://').replace('[@]', '@').strip(), flags=re.I)
KINDS = {'ipv4': 'ip', 'ipv6': 'ip', 'ip': 'ip', 'ip address': 'ip', 'cidr': 'range', 'ipv4-cidr': 'range', 'domain': 'domain', 'url': 'url',
         'sha256': 'sha256', 'sha256 hash': 'sha256', 'sha1': 'sha1', 'md5': 'md5', 'md5 hash': 'md5',
         'user_agent': 'ua', 'user-agent': 'ua', 'user agent': 'ua', 'file_path': 'file', 'file_name': 'file', 'file path': 'file', 'filename': 'file', 'path': 'file', 'filename-pattern': 'file', 's3-key': 'file',
         'url_path': 'path', 'uri_string': 'path', 'uri-path': 'path', 'string': 'word', 'string_marker': 'word', 'other': 'word', 'http_header': 'word', 'http-header': 'word',
         'cloud-resource-name': 'word', 'cloud-resource-name-pattern': 'word', 'aws-session-name': 'word', 'account_name': 'account', 'account': 'account', 'account-pattern': 'account', 'email': 'account', 'email address': 'account',
         'scheduled_task': 'task', 'sql-agent-job': 'task', 'registry_run': 'task', 'container_image': 'image', 'docker_image': 'image', 'docker-image': 'image', 'entra-app-id': 'app', 'azure_app_id': 'app'}
DROP_TYPES = {'exploited_cve', 'port', 'asn', 'favicon_mmh3', 'favicon-mmh3', 'favicon-sha256', 'yara_rule', 'detection_name', 'av-detection', 'git_commit', 'github_repo', 'host', 'tls_cert_cn', 'x509-cn', 'x509-sha256', 'ja4',
              'http-title', 'http-cookie', 'banner-sha1', 'mutex', 'runner_label', 'ssh key fingerprint', 'intent-id', 'ip_port', 'domain-dualuse', 'ssid', 'user-agent-pattern', 'type'}
# Services that everybody uses, and values that say nothing. They are left out, because a search for them finds ordinary work
COMMON = {'webhook.site', 'dnslog.cn', '*.dnslog.cn', 'trycloudflare.com', 'api.anthropic.com', 'api.deepseek.com', 'open.bigmodel.cn', 'api.x.ai', 'api.openai.com', 'api.keenable.ai', 'api.github.com', 'github.com',
          'raw.githubusercontent.com', 'api.db-ip.com', 'example.com', 'example.local', 'oast.me', 'oast.fun', 'oast.pro', 'oast.live', 'oast.site', 'oast.online', 'interact.sh', 'fldubai.com', 'deutz-diagnose.de', 'tmpfiles.org', 'catbox.moe', 'pastebin.com', 'api.telegram.org',
          'nousresearch.com', 'hermes-agent.nousresearch.com', 'openrouter.ai', 'api.groq.com', 'pool.supportxmr.com', 'ntfy.sh', 'mail.tm', 'us.1024proxy.io', 'us.1024proxy.io:3000', 'update.deutz-diagnose.de', 'gsocket.io',
          'mozilla/5.0', 'rce', 'recon', 'curl', 'python-requests', 'artex', 'probe', 'pentest', 'sysmon', 'zq', 'specter', 'pentestai', 'systemupdate', 'move_uploaded_file', 'http', 'aiohttp', 'httpx', 'ua', 'config', 'cmd.aspx', 'a.aspx', '/a.aspx', 'prefill.json', 'confirm.php', 'confirmation.php',
          '/check_in', '/login', '/admin', 'python3 -m http.server 8888', '/usr/sbin/systemd-logind', 'windows admin center', 'docker build', 'd.exe', '1.ps1', 'x.ps1', 'q.txt', 'z1.txt', 'x.js', 'app.js', 'a.txt', 'svchosts.exe ', 'winsvc.exe ', '/assets/app.min.js', 'zoom.exe'}
GENERIC_UA = re.compile(r'^(mozilla/5\.0( \([^)]*\))?( applewebkit/[\d.]+)?( \(khtml, like gecko\))?( chrome/[\d.]+)?( safari/[\d.]+)?( gecko/\d+)?( firefox/[\d.]+)?( edg/[\d.]+)?|python-requests/[\d.]+|python-urllib/[\d.]+|python/[\d.]+ aiohttp/[\d.]+|curl/[\d.]+|boto3?/[\d.]+.*|boto(3|core)/[\d.]+|go-http-client/[\d.]+|axios/[\d.]+|aws-cli/.*|node|okhttp/[\d.]+|python-httpx/[\d.]+|claude-cli/.*|codex_exec/.*|pi/[\d.]+|claude-user \(claude-code/2.*|fuzz faster u fool.*)$', re.I)
def value(kind, v):
    """The value as it is searched for, or None when it can't be used"""
    v = fang(v)
    if re.match(r'([A-Z]?:\\|/(etc|tmp|usr|opt|app|root|var)/)', v) and kind in ('path', 'word'): kind = 'file'
    if kind == 'word' and re.fullmatch(r'[^\s/]+\.(aspx|jsp|txt|ps1|exe|php)', v): kind = 'file'
    v = re.sub(r'\s*[\[(](exact|substring|contains|prefix)[^\])]*[\])]?$', '', v, flags=re.I).strip()
    if not v or v.lower() in COMMON or len(v) > 300 or '\n' in v: return None
    if kind in ('ip', 'range'):
        try:
            if '/' in v:
                n = ipaddress.ip_network(v, strict=False)
                return ('range', str(n)) if n.is_global or n.version == 6 or not n.is_private else None
            a = ipaddress.ip_address(v)
            return ('ip', str(a)) if a.is_global and str(a) not in ('8.8.8.8', '8.8.4.4', '1.1.1.1', '1.0.0.1', '9.9.9.9') else None
        except ValueError: return None
    if kind in ('sha256', 'sha1', 'md5'):
        v = v.lower().removeprefix('sha256:')
        return (kind, v) if re.fullmatch(r'[0-9a-f]{%d}' % {'sha256': 64, 'sha1': 40, 'md5': 32}[kind], v) else None
    if kind == 'domain':
        v = v.lower().removeprefix('*.').rstrip('/')
        if '/' in v: return ('url', v)
        return ('domain', v) if re.fullmatch(r'[a-z0-9_-]+(\.[a-z0-9_-]+)+', v) else None
    if kind == 'url':
        if re.match(r'https?://(api\.github\.com|api\.groq\.com|github\.com|huggingface\.co/docs)', v): return None
        return ('url', v)
    if kind == 'ua': return ('ua', v) if not GENERIC_UA.match(v) else None
    if kind == 'word':
        if GENERIC_UA.match(v) or re.fullmatch(r'AS\d+|CVE-.*', v) or len(v) < 5: return None
    if kind == 'image' and v.lower() in ('alpine', 'busybox', 'ubuntu'): return None
    if kind in ('file', 'path') and len(v) < 5: return None
    return (kind, v)

# ---------- reports ----------
reports = {}       # address -> {p, d, t}
def norm(u):
    u = u.strip().split('#')[0].split('?')[0].rstrip('/')
    u = u.replace('/en-gb/', '/en-us/').replace('https://censys.com', 'https://www.censys.com').replace('https://sophos.com', 'https://www.sophos.com')
    m = re.match(r'https://raw\.githubusercontent\.com/([^/]+/[^/]+)/(main|master)/(.*)', u)
    if m: u = f'https://github.com/{m[1]}/blob/{m[2]}/{m[3]}'
    return {'https://www.ic3.gov/csa/2026/261113.pdf': FLASH, 'https://www.ic3.gov/CSA/2026/261113.csv': FLASH, 'https://threatdefence.com/article/artex-source-code-signals-deep-hunting': TDA}.get(u, u)
FLASH, PSA = 'https://www.ic3.gov/CSA/2026/261113.pdf', 'https://www.ic3.gov/PSA/2026/PSA261205'
TDA = 'https://threatdefence.com/article/artex-agentic-attack-framework-detection-hunting'
TALOS = 'https://github.com/Cisco-Talos/IOCs/blob/main/2026/11/artex-and-beyond.txt'
RL = 'https://3375217.fs1.hubspotusercontent-na1.net/hubfs/3375217/ReveringLabs_IOCs_artex.csv'
CISA = 'https://github.com/cisagov/Detection_Rules/blob/develop/Sigma_Rules/2026/ARTEX/CISA_SIGMA_261455_r1v1_ARTEX_TLP_CLEAR'
WIZA, WIZB = (f'https://github.com/wiz-sec-public/wiz-research-iocs/blob/main/reports/{f}' for f in ('agentic_attacks_in_the_wild_iocs.csv', 'black_october_iocs.csv'))
U42 = 'https://github.com/PaloAltoNetworks/Unit42-timely-threat-intel/blob/main/'
AWN = 'https://github.com/rtkwlf/wolf-tools/blob/main/pack_alerts/'
TDR = 'https://github.com/ThreatDefence/agentic-attack-detections'

# ---------- collecting ----------
FW = ['artex', 'cairn', 'cyberstrikeai', 'hermes', 'strix', 'pentagi', 'hexstrike', 'clpz', 'villager', 'pentestgpt', 'unnamed']
LEVEL = {'low': 0, 'medium': 1, 'high': 2}
found = {}         # (kind, value in lower case) -> row
skipped = Counter()
def add(kind, v, *, fw, conf, url='', who='', day='', seen='', note='', rank=5, by=''):
    k = KINDS.get(kind.lower(), None) if kind not in set(KINDS.values()) else kind
    if not k: skipped[f'type {kind}'] += 1; return
    got = value(k, v)
    if not got: skipped[f'value {k}'] += 1; return
    k, v = got
    r = found.setdefault((k, v.lower()), dict(k=k, v=v, fw=set(), conf=[], src={}, day=[], seen=[], notes=[], by=set()))
    r['fw'] |= set(fw.split()) & set(FW); r['conf'].append((by, LEVEL[conf])); r['by'].add(by)
    if url:
        u = norm(url); r['src'].setdefault(u, rank)
        if who or day: reports.setdefault(u, {}).setdefault('p', who); day and reports[u].setdefault('d', day)
    if re.fullmatch(r'20\d\d-\d\d(-\d\d)?', day or ''): r['day'].append(day)
    if seen: r['seen'].append(seen)
    if note: r['notes'].append((rank, re.sub(r'\s+', ' ', note).strip()))

MONTH = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}
def last_day(s):
    """The last day in a text such as 'Oct 31-Nov 23 2026' or 'last seen Feb 26, 2026'"""
    days = [f'{y}-{MONTH[m[:3]]:02}-{int(d):02}' for m, d, y in re.findall(r'\b([A-Z][a-z]{2})[a-z]* (?:\d{1,2}-)?(\d{1,2}),? (202\d)', s) if m[:3] in MONTH]
    days += re.findall(r'seen (202\d-\d\d-\d\d)', s)
    return max(days, default='')

# 1. ThreatDefence: the frameworks that somebody reported in a real attack
for x in rows(REPOS[0], 'iocs/indicators.csv'):
    if not set(x['framework'].split()) & set(FW): continue
    own = 'review of' in x['source'].lower()
    if own and (LEVEL[x['confidence']] < 2 or x['type'] in ('domain', 'url') or 'favicon' in x['context'].lower() or 'icon ' in x['context'].lower()): continue  # names of the makers, and icons
    if x['type'] in ('string', 'docker_image') and x['confidence'] == 'low': continue
    url = x['source_url'] if x['source_url'] != TDR else f'{TDR}/tree/main/frameworks/clpz' if 'clpz' in x['framework'] else TDR
    add(x['type'] if '/' not in x['value'] or x['type'] != 'ipv4' else 'cidr', x['value'], fw=x['framework'], conf=x['confidence'], url=url, day=x['reported'], who=x['source'], note=('From its source code: ' if own else '') + x['context'], rank=3, by='td')
# 2. Cipher Cortex
DULL = re.compile(r'delivery file from the|exposed ARTEX path on the operator|operator workspace|query files named|YARA|Go symbol|Detection indicators only', re.I)
for x in rows(REPOS[1], 'iocs.csv'):
    if x['type'] in DROP_TYPES: continue
    if DULL.search(x['notes']): skipped['on the attacker’s own server'] += 1; continue
    conf = {'confirmed': 'high', 'high': 'high', 'medium': 'medium', 'suspected': 'low'}[x['confidence']]
    fw = 'cyberstrikeai artex' if 'yberStrikeAI' in x['notes'] else 'hermes artex' if 'Hermes' in x['notes'] else 'artex'
    for u in re.split(r' [|;] ', x['source_url']):
        add(x['type'], x['indicator'], fw=fw, conf=conf, url=u, day=x['first_reported'], note=x['notes'], rank=6, by='cc')
# 3. artex-threat-intel
told = {x['source_id']: x for x in rows(REPOS[2], 'iocs/sources.csv')}
for x in told.values():
    reports.setdefault(norm(x['url']), {}).update({k: v for k, v in dict(p=re.sub(r' \((source code|breached company|security advisory)\)', '', x['publisher']), d=x['date'], t=re.sub(r' \([^)]*(updated|undated|no IOCs|source code|values)[^)]*\)', '', x['title'])).items() if v})
for x in rows(REPOS[2], 'iocs/iocs.csv'):
    if x['type'] in DROP_TYPES: continue
    ids = [i for i in x['sources'].split(';') if i in told]
    only_list = all(i in ('TALOS-RL-202611', 'RL-202611', 'CISA-SIGMA-261455') for i in ids)
    if ids == ['CISA-SIGMA-261455'] and x['type'] == 'string': continue        # names of single victims' accounts, without a word on what they are
    fw = 'cyberstrikeai artex' if 'yberStrikeAI' in x['context'] else 'artex'
    for i in ids: add(x['type'], x['indicator'], fw=fw, conf='medium' if only_list and x['confidence'] == 'low' and x['type'] == 'ipv4' else x['confidence'], url=told[i]['url'], day=x['first_seen'], note='' if only_list else x['context'], rank=2, by='ati')
# 4. TeroSec: what the others don't have
for x in rows(REPOS[3], 'ARTEX IOCs.csv'):
    if x['tipo'] in DROP_TYPES or x['no_bloquear'] and x['tipo'] != 'ipv4': continue
    got = value(KINDS[x['tipo']], x['indicador'])
    if not got: continue
    if got and (got[0], got[1].lower()) not in found:
        if x['tipo'] not in ('ipv4', 'ipv6', 'domain', 'url', 'sha256', 'azure_app_id'): continue
        add(x['tipo'], x['indicador'], fw='artex', conf={'A': 'high', 'B': 'medium', 'C': 'low'}[x['nivel']], url=x['url'], day=x['fecha_reporte'], who=re.sub(r'^\w+ \((.*)\)$', r'\1', x['fuente']), note='' if re.search(r'[áéíóúñ]|\b(de|para|con)\b', x['notas']) else x['notas'], rank=7, by='ts')
# 5. the originals that come as files
raw = {}
raw[TALOS] = text(REPOS[5], '2026/11/artex-and-beyond.txt')
for v in re.findall(r'^[\d.\[\]]+$', raw[TALOS], re.M): add('ip', v, fw='artex', conf='medium', url=TALOS, day='2026-11-13', rank=4, by='talos')
raw[CISA] = text(REPOS[9], 'Sigma_Rules/2026/ARTEX/CISA_SIGMA_261455_r1v1_ARTEX_TLP_CLEAR')
part = ''
for line in raw[CISA].splitlines():
    m = re.match(r"\s+keywords_(\w+):", line); part = m[1] if m else part
    m = re.match(r"\s+- '(.*)'\s*$", line)
    if m and part in ('sha256', 'md5', 'ips', 'domains'): add({'ips': 'ip', 'domains': 'domain'}.get(part, part), m[1], fw='artex', conf='medium', url=CISA, day='2026-11-25', rank=5, by='cisa')
for u, f in ((WIZA, 'reports/agentic_attacks_in_the_wild_iocs.csv'), (WIZB, 'reports/black_october_iocs.csv')):
    raw[u] = text(REPOS[8], f)
    for x in csv.DictReader(io.StringIO(raw[u])):
        if x['Type'].lower() not in KINDS: continue
        d = x['Description']; victim = re.match(r'(\w+( AI)?) incident', d)
        if u == WIZB and victim and not re.match(r'Bitrise|Chainstack|Dosu|Apify|Airbyte|Barracuda|Fireworks|Railway|Zeabur', victim[1]): continue   # nobody names an AI agent there
        sure = re.match(r'Bitrise|Chainstack|Dosu|Apify|Airbyte|Barracuda|Railway', d)
        if x['Type'] == 'Other' and (not sure or 'low confidence' in d): continue
        for one in ([x['Source']] if x.get('Source', '').startswith('http') else []) + [u]:
            add(x['Type'], x['Value'], fw='artex' if sure else 'unnamed', conf='low' if 'low confidence' in d or 'correlate only' in d or 'may be a failed' in d else 'medium', url=one, day='2026-12-16' if u == WIZB else '2026-11-23', seen=last_day(d), note=d, rank=1 if one != u else 4, by='wiz')
for f, fw in (('2026-10-30-activity-using-ARTEX-agentic-AI.txt', 'artex'), ('2026-12-15-ARTEX-use-in-CL-CRI-1331-activity.txt', 'artex'), ('2026-12-21-ARTEX-agent-prompts-and-attacks.txt', 'artex')): raw[U42 + f] = text(REPOS[6], f)
for d in ('202611-antifox-alibaba-hosted-platforms-facilitate-web-cloud-intrusions', '202612-antifox-tencent-entra-id-m365-sharepoint', '202612-threat-actors-abuse-vendor-service-principals-and-aws-keys'): raw[f'{AWN}{d}/README.md'] = text(REPOS[7], f'pack_alerts/{d}/README.md')
raw['https://github.com/sophoslabs/IoCs/blob/master/NemesIIS_IOCs_Dec2026.csv'] = text(REPOS[10], 'NemesIIS_IOCs_Dec2026.csv')
TAL8 = 'https://github.com/Cisco-Talos/IOCs/blob/main/2026/08/UAT-10147%20integrates%20agentic%20AI.txt'
raw[TAL8] = text(REPOS[5], '2026/08/UAT-10147 integrates agentic AI.txt')
for line in raw[TAL8].splitlines():
    v = fang(line)
    kind = 'url' if v.startswith('http') else 'sha256' if re.fullmatch('[0-9a-f]{64}', v) else 'ip' if re.fullmatch(r'[\d.]+', v) else ''
    if kind: add(kind, v, fw='pentestgpt', conf='medium', url=TAL8, day='2026-08-20', note='From the intrusions of UAT-10147, a Chinese-speaking group that used PentestGPT and other AI tools after it was inside', rank=1, by='talos')
# 6. read by hand
for x in csv.DictReader(open(here / 'by-hand.csv', encoding='utf-8')):
    add(x['type'], x['value'], fw=x['framework'], conf=x['confidence'], url=x['url'], who=x['publisher'], day=x['reported'], seen=x['seen'], note=x['note'], rank=0, by='hand')
# 7. addresses where only the screen of a tool was seen
screens = defaultdict(list)
for x in rows(REPOS[1], 'iocs.csv'):
    if x['type'] == 'host':
        got = value('ip', x['indicator'])
        if got: screens[got[1]].append(('artex', x['first_reported']))
tricks = set()
for x in rows(REPOS[0], 'exposure/consoles.csv'):
    fw = x['framework']
    if fw not in ('artex', 'cairn', 'cyberstrikeai', 'strix', 'pentagi', 'hexstrike'): continue
    got = value('ip', x['address'])
    if not got: continue
    if x['honeypot']: tricks.add(got[1])
    else: screens[got[1]].append((fw, x['last_seen']))
only = {}
for ip, l in screens.items():
    last = max(d for _, d in l)
    r = found.get(('ip', ip))
    if r: r['seen'].append(last); r['screen'] = last
    elif ip not in tricks: only[ip] = (' '.join(sorted({f for f, _ in l}, key=FW.index)), last)

# ---------- what was compared with the original ----------
checked = set()
plain = {u: fang(t).lower() for u, t in raw.items()}
for (k, low), r in found.items():
    for u in r['src']:
        if u in plain and re.search(r'(?<![\w.])' + re.escape(low) + r'(?![\w])', plain[u]): checked.add((k, low))
for x in rows(REPOS[4], 'indicators/indicators-graded.csv'):
    got = x['trace_status'].startswith('verified') and KINDS.get(x['type']) and value(KINDS[x['type']], x['value'])
    if got: checked.add((got[0], got[1].lower()))
for (k, low), r in found.items():
    if 'hand' in r['by']: checked.add((k, low))
sample = set()
for x in csv.DictReader(open(here / 'checked.csv', encoding='utf-8')):
    key = (x['type'], x['value'].lower())
    (checked if x['how'] == 'each' else sample).add(key)

# ---------- what to know before using a value ----------
CLOUDFLARE = [ipaddress.ip_network(n) for n in '104.16.0.0/12 172.64.0.0/13 162.158.0.0/15 173.245.48.0/20 188.114.96.0/20 190.93.240.0/20 198.41.128.0/17 141.101.64.0/18 2606:4700::/32 2a06:98c0::/29 2a09:bac0::/29'.split()]
BIG = [ipaddress.ip_network(n) for n in '142.250.0.0/15 172.217.0.0/16 216.58.192.0/19 74.125.0.0/16 173.194.0.0/16 64.233.160.0/19 151.101.0.0/16 199.232.0.0/16 185.199.108.0/22 140.82.112.0/20 13.107.0.0/16'.split()]  # front doors of Google, Fastly, GitHub and Microsoft
SHARED = re.compile(r'\bTor\b|WARP|\bVPN\b|residential|proxy exit|mobile (proxy|carrier)|shared (exit|infrastructure|address)|Cloudflare|do not block|CGNAT', re.I)
REAL = re.compile(r'^(deutz-diagnose\.de|[0-9a-f-]{36}$)', re.I)
PATTERN = re.compile(r'\*|###|<[^>]*>|\{(?![0-9A-F]{8}-)|\[[0-9a-z]-|\.\.\.|…|\\d[+{]|\(e\.g\.| / |\((masquerade|hidden|loader)')
NOISY = {'shell.aspx', 'shell.html', 'shell2.html', 'poc.html', 'poc2.html', 'pwn.html', 'tok.html', 'msdtc.exe', 'exploit.class', 'edge.exe', 'libcef.dll', 'jcef_helper.exe', 'relay.php', 'winupdate', 'systemd --user', 'qs4.html', 'config.json', 'mark51-', 'hello123', '/etc/ispip.clang.cn/all_cn.txt',
         'certificate.cer', 'deploy.ps1', 'update.exe', 'agent.exe', 'loader.exe', 'payload.exe', 'test.aspx', 'test.txt', 'proof.txt', 'results.json', 'output.txt', 'nginx-ssl early hints', 'admin-probe/1.0', 'azure-toolkit/1.0', 'graph-worker/1.0', 'evil.com', 'probe@gmail.com', 'artx@example.com', 'artx@example.local', 'marker123', 'record_fact', 'shell_send', 'notexist-xyz', 'rt-agent', 'netns-probe', 'mozilla/5.0 hunt', 'mozilla/5.0 (spa-api-recon', 'code.newcli.com', 'vxcontrol/kali-linux'}
def inside(ip, nets):
    a = ipaddress.ip_address(ip); return any(a.version == n.version and a in n for n in nets)

# The notes of the collections, in plain words where many values share one. The rest keeps the words of its source
SAY = [
    (r'^(ARTEX Infrastructure \(Talos\)|ARTEX & Forks Infrastructure|ARTEX infrastructure seen by Talos|ARTEX-associated infrastructure|ARTEX-associated address|ARTEX servers$)', 'On a list of servers tied to ARTEX or a copy of it. Most of them were only seen with an ARTEX screen, which doesn\'t prove an attack'),
    (r'^ARTEX & Forks Operator Binary', 'Program file of ARTEX or a copy of it, on a list from ReversingLabs'),
    (r'^FBI PSA', 'Address that ARTEX attacks came from, often a proxy or VPN, so it may belong to somebody else by now'),
    (r'^eSentire Research IP', 'In an eSentire advisory on ARTEX, AntiFox and others, which doesn\'t say what the address did'),
    (r'^CyberSuperMan \(Group-IB\).*', 'From the server of an attacker who used ARTEX and CyberStrikeAI against lenders and payment firms'),
    (r'^Listed in the NYDFS ARTEX alert, no per-value context', 'In the ARTEX alert of the New York financial regulator, which doesn\'t say what it did'),
    (r'^Security Joes ARTEX hunt: 26 custom operator tools.*', 'One of 26 tools the attackers wrote themselves, found by Security Joes'),
    (r'^Looked at', 'Looked at'),
]
def note_of(r):
    l = [n for _, n in sorted(r['notes'], key=lambda x: x[0]) if n]
    if not l: return ''
    good = [n for n in l if not any(re.search(p, n) for p, _ in SAY)]
    n = good[0] if good else l[0]
    if not good:
        for p, w in SAY:
            if re.search(p, n): n = w + (re.sub(p, '', n) if 'NYDFS' in p else ''); break
        cut = re.search(r'misuse\. (Censys: .*|Listed.*)$', l[0])
        if cut: n += '. ' + cut[1]
    n = re.sub(r'^From its source code: ', '', n)
    n = re.sub(r'\bIOCs?\b', 'indicator', n).replace('; framework not stated per IP (Wiz)', '. Wiz doesn\'t name the AI agent').replace(' — ', ', ').replace('–', '-')
    if len(n) > 330:
        head = n[:330]; n = head[:max(head.rfind('. '), head.rfind('; '), head.rfind(', ') if head.rfind('. ') < 80 else 0)] or head
    return n.rstrip(' ;,.')
# An AI agent is reported, but the report doesn't say which one
NONAME = re.compile(r'fireworks\.ai|hub\.ivanti\.com|storm-3429|ivanti-takes-cloud|wiz-research-iocs')
rowsout = []
for (k, low), r in found.items():
    srcs = [u for u, _ in sorted(r['src'].items(), key=lambda x: x[1])]
    if all('segu-info.com.ar' in u for u in srcs): skipped['no origin named'] += 1; continue       # a list of lists, without its origin
    srcs = [u for u in srcs if 'segu-info' not in u]
    if k == 'ip' and inside(r['v'], BIG): skipped['address of Google, GitHub, Fastly or Microsoft'] += 1; continue
    allnotes = ' '.join(n for _, n in r['notes'])
    if 'favicon' in allnotes.lower() and k in ('sha256', 'md5', 'sha1'): skipped['icon'] += 1; continue
    if k == 'ip' and all('rstcloud.com' in u for u in srcs): only.setdefault(r['v'], ('pentagi', '2026-11-02')); continue
    hand = [c for b, c in r['conf'] if b == 'hand']; single = [c for b, c in r['conf'] if b not in ('talos', 'cisa', 'wiz')]
    conf = hand[0] if hand else min(single) if single else min(c for _, c in r['conf'])
    if any('fortinet.com' in u for u in srcs):        # Fortinet doesn't speak of ARTEX. Only ThreatDefence ties these to it
        conf = min(conf, 1); srcs += [TDA] if TDA not in srcs else []; r['notes'].append((-1, (note_of(r) or 'Served malware to SQL servers') + '. Fortinet\'s report doesn\'t mention ARTEX, ThreatDefence ties it to ARTEX'))
    flags = []
    if r['fw'] == {'artex'} and all(NONAME.search(u) for u in srcs) and not any('Bitrise' in n or 'Chainstack' in n or 'Dosu' in n or 'Apify' in n or 'Airbyte' in n or 'Barracuda' in n or 'Railway' in n for _, n in r['notes']): r['fw'] = {'unnamed'}
    if 'Not attributed to Cairn' in allnotes: r['fw'] = {'unnamed'}
    if k in ('ip', 'domain', 'url'): r['seen'] += [last_day(n) for _, n in r['notes'] if last_day(n)]
    if all(n.startswith('From its source code') for _, n in r['notes']) and r['notes'] or all('github.com' in u and '/blob/' not in u.replace('wiz-research', '/blob/') or 'pentestgpt_agent' in u for u in srcs) and k not in ('ip', 'domain', 'url') and 'ThreatDefence' not in srcs[0]: flags.append('code')
    if re.search(r'public tool|PrintSpoofer|GodPotato|mimikatz|chisel|plink|fscan|\bgost\b', allnotes, re.I) and k in ('sha256', 'sha1', 'md5'): flags.append('public')
    if k == 'ip' and (inside(r['v'], CLOUDFLARE) or SHARED.search(allnotes)): flags.append('shared')
    if REAL.search(r['v']) and (k in ('url', 'app')): flags.append('real')
    if PATTERN.search(r['v']) and k != 'url': flags.append('pattern')
    if low in NOISY or 'HeadlessChrome' in r['v'] or k == 'word' and len(low) < 8 and not re.search(r'art[ex]|zz|clpz|pojun|nemes|vfy', low): flags.append('noisy')
    full = [d for d in r['day'] if len(d) == 10] or r['day']
    how = 2 if (k, low) in checked else 1 if (k, low) in sample else 0
    rowsout.append(dict(k=k, v=r['v'], f=sorted(r['fw'], key=FW.index), c=conf, s=srcs[:6], more=max(0, len(srcs) - 6), d=max(full) if full else '', l=max([x for x in r['seen'] if x <= TODAY], default=''), n=note_of(r), g=flags, h=how))
for ip, (fw, last) in only.items():
    if inside(ip, BIG): continue
    rowsout.append(dict(k='ip', v=ip, f=fw.split(), c=-1, s=['https://github.com/CipherCortex/artex-iocs', f'{TDR}/tree/main/exposure'] if fw == 'artex' and ip in {x for x in screens if any(f == 'artex' for f, _ in screens[x])} else [f'{TDR}/tree/main/exposure'], more=0, d='', l=last, n='', g=['shared'] if inside(ip, CLOUDFLARE) else [], h=0))

# ---------- the file for the site ----------
NAMES = [('microsoft.com/en-us/security', 'Microsoft'), ('reversinglabs|hubspotusercontent', 'ReversingLabs'), ('wiz-sec-public|wiz.io', 'Wiz'), ('csirt.divd.nl', 'DIVD'), ('vulncheck', 'VulnCheck'), ('fireworks.ai', 'Fireworks AI'), ('jamesbrine', 'James Brine'), ('Cisco-Talos', 'Cisco Talos'),
         ('socradar', 'SOCRadar'), ('accenture', 'Accenture'), ('IdoNaor1', 'Ido Naor, Security Joes, on X'), ('ivanti.com', 'Ivanti'), ('thehackernews', 'The Hacker News'), ('airbyte', 'Airbyte'), ('atos.ai', 'Atos'), ('blackpointcyber', 'Blackpoint Cyber'), ('infrawatch', 'Infrawatch'), ('huntback|lupovis', 'Lupovis'),
         ('cypho', 'Cypho'), ('jfrog', 'JFrog'), ('bi.zone', 'BI.ZONE'), ('sophoslabs|sophos.com', 'Sophos'), ('terracenetworks', 'Terrace Networks'), ('safedep', 'SafeDep'), ('nviso', 'NVISO'), ('darktrace', 'Darktrace'), ('etugen', 'Etugen'), ('hunt.io', 'Hunt.io'), ('crocodylii', 'crocodylii on X'), ('exaforce', 'Exaforce'),
         ('zafran', 'Zafran'), ('flare.io', 'Flare'), ('Darkfibr3', 'DarkFibre on X'), ('zeabur', 'Zeabur'), ('cynet', 'Cynet'), ('previdian', 'Previdian'), ('fieldeffect', 'Field Effect'), ('eyalsela', 'Eyal Sela on X'), ('akaclandestine', 'Clandestine on X'), ('norforge', 'NorForge'), ('binarydefense', 'Binary Defense'),
         ('inthecyber', 'InTheCyber'), ('infostealers', 'Hudson Rock'), ('bleepingcomputer', 'BleepingComputer'), ('cyber-threat.net', 'cyber-threat.net'), ('reliaquest', 'ReliaQuest'), ('rayyanekaputra', 'rayyanekaputra on X'), ('silentpush', 'Silent Push'), ('ddaily', 'Digital Daily'), ('frappe', 'Frappe'), ('cisagov', 'CISA'),
         ('Unit42-timely|unit42', 'Unit 42'), ('rtkwlf|arcticwolf', 'Arctic Wolf'), ('ThreatDefence|threatdefence', 'ThreatDefence'), ('CipherCortex', 'Cipher Cortex'), ('ic3.gov', 'FBI'), ('dfs.ny.gov', 'New York State Department of Financial Services'), ('fortinet', 'Fortinet'), ('huntress', 'Huntress'), ('threatdown', 'ThreatDown'),
         ('chainstack', 'Chainstack'), ('eye.security', 'Eye Security'), ('esentire', 'eSentire'), ('group-ib', 'Group-IB'), ('sentinelone', 'SentinelOne'), ('gambit', 'Gambit Security'), ('straiker', 'Straiker'), ('zscaler', 'Zscaler'), ('aws.amazon', 'Amazon Web Services'), ('jpcert', 'JPCERT/CC'), ('ahnlab', 'AhnLab'), ('brandefense', 'Brandefense'), ('MichalKoczwara', 'Michal Koczwara on X'), ('crowdsec', 'CrowdSec'), ('abhisecurity', 'Abhi Security')]
DATES = {FLASH: '2026-11-13', PSA: '2026-12-05', TALOS: '2026-11-13', CISA: '2026-11-25', WIZA: '2026-11-23', WIZB: '2026-12-16', f'{TDR}/tree/main/exposure': '2026-12-31', 'https://github.com/CipherCortex/artex-iocs': '2026-12-31'}
TITLES = {RL: 'List of addresses (CSV)', TALOS: 'artex-and-beyond.txt', CISA: 'Sigma rule 261455', WIZA: 'Agentic attacks in the wild (CSV)', WIZB: 'Black October (CSV)', FLASH: 'FLASH 20261113-001', PSA: 'Public service announcement on ARTEX', f'{TDR}/tree/main/exposure': 'Screens found by scanning', 'https://github.com/CipherCortex/artex-iocs': 'Collection, screens found by scanning'}
def stem(v):
    """What a search can use of a value with placeholders: the part before or after them, if it ends at a sign that isn't a letter or digit"""
    v = re.split(r' \(| / ', v)[0].strip()
    if v.lower() in ('artex', 'artx', '%temp%\\svchost.exe') or ' | ' in v: return ''
    if not PATTERN.search(v): return v if len(v) > 4 else ''
    bits = [b for b in re.split(r'<[^>]*>|\*|\[[^\]]*\](\{[^}]*\})?|\{[^}]*\}|…|\.\.\.|\\d\+?', v) if b]
    if len(bits) != 1: return ''
    b = bits[0]
    if v.startswith(b) and b[-1:].isalnum() or not v.startswith(b) and b[:1].isalnum(): return ''
    return b if len(b) > 4 else ''
urls = [u for u, _ in Counter(u for r in rowsout for u in r['s']).most_common()]
def name(u):
    for p, n in NAMES:
        if re.search(p, u): return n
    return reports.get(u, {}).get('p') or re.sub(r'^www\.', '', u.split('/')[2])
def title(u):
    t = TITLES.get(u) or reports.get(u, {}).get('t', '')
    if not t and '/blob/' in u or '/tree/' in u and not t: t = re.sub(r'%20', ' ', u.split('/')[-1]) if '/blob/' in u else 'Source code of ' + '/'.join(u.split('/')[3:5])
    return re.sub(r'\s+', ' ', t).strip()
def day(u):
    d = DATES.get(u) or reports.get(u, {}).get('d', '')
    m = re.search(r'/(20\d\d)[/-](\d\d)[/-](\d\d)[/-]', u)
    return d if re.fullmatch(r'20\d\d(-\d\d){0,2}', d) else '-'.join(m.groups()) if m else ''
groups, stems = defaultdict(list), {}
for r in rowsout:
    if 'pattern' in r['g']:
        t = stem(r['v'])
        if t: stems[r['v']] = t
    groups[json.dumps([r['k'], r['f'], r['c'], r['s'], r['more'], r['d'], r['l'], r['n'], r['g'], r['h']])].append(r['v'])
def order(v):
    try: return (0, int(ipaddress.ip_address(v)), '')
    except ValueError: return (1, 0, v.lower())
at = {u: i for i, u in enumerate(urls)}
data = dict(date=TODAY, kinds=dict(Counter(r['k'] for r in rowsout)), sources=[dict(p=name(u), t=title(u), d=day(u), u=u) for u in urls], stems=dict(sorted(stems.items())), groups=[])
for key, vals in groups.items():
    k, f, c, sr, more, d, l, n, g, h = json.loads(key)
    row = dict(k=k, f=f, c=c, s=[at[u] for u in sr], v=sorted(vals, key=order))
    for a, b in (('m', more), ('d', d), ('l', l), ('n', n), ('g', g), ('h', h)):
        if b: row[a] = b
    data['groups'].append(row)
KINDS_ORDER = 'ip range domain url sha256 sha1 md5 ua file path word account task image app'.split()
data['groups'].sort(key=lambda g: (-g['c'], KINDS_ORDER.index(g['k']), 'shared' in g.get('g', []) or 'noisy' in g.get('g', []), g['f'], -len(g['v']), g['v'][0]))
out.write_text('{\n' + ',\n'.join(f'"{k}": ' + ('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in v) + '\n]' if isinstance(v, list) else json.dumps(v, ensure_ascii=False)) for k, v in data.items()) + '\n}\n', encoding='utf-8')
print(f'{sum(1 for r in rowsout if r["c"] >= 0)} indicators and {sum(1 for r in rowsout if r["c"] < 0)} addresses with only a screen, {len(urls)} sources, {len(data["groups"])} groups, {out.stat().st_size // 1024} KB')
print('compared with the original: ' + str(Counter(r['h'] for r in rowsout if r['c'] >= 0)), 'flags', dict(Counter(g for r in rowsout for g in r['g'])), 'left out', dict(skipped), sep='\n')
