#!/usr/bin/env python3
"""Run the KQL of the page with the indicators on Microsoft's own Kusto engine, against planted rows.

  node tests/iocs/make.mjs > /tmp/iocs-kql.json && python3 tests/iocs/run.py /tmp/iocs-kql.json

It needs the emulator, see tests/hunts/README.md. For every kind of trace and every table, one row with an indicator and one
ordinary row are planted: the first has to come back, the second must not. Then every single value is looked for in a longer text.
"""
import concurrent.futures, importlib.util, json, os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('hunts', os.path.join(here, '..', 'hunts', 'run.py')); hunts = importlib.util.module_from_spec(spec); spec.loader.exec_module(hunts)
made, bad, n = json.load(open(sys.argv[1], encoding='utf-8')), 0, 0
q = lambda s: json.dumps(str(s))
# which column of a table holds the trace. The first that the query names
LONG = {'FolderPath', 'ProcessCommandLine', 'AdditionalFields', 'RemoteUrl', 'CommandLine', 'SyslogMessage', 'EventData', 'RequestURL', 'UserAgent', 'csUserAgent', 'TargetResources', '_ResourceId', 'csUriStem', 'CsUriStem', 'ObjectName', 'Name'}
WHERE = re.compile(r'(?:tostring\(|strcat\(|ipv4_is_in_any_range\(|replace_string\()?\b(Ip|RemoteIP|IPAddress|CallerIpAddress|SourceIpAddress|SourceIP|cIP|RemoteUrl|AdditionalFields|FolderPath|ProcessCommandLine|SHA256|SHA1|MD5|FileHash|UserAgent|csUserAgent|AccountUpn|UserPrincipalName|ApplicationId|AppId|Name|RequestURL|CommandLine|SyslogMessage|TargetResources|_ResourceId|csUriStem|CsUriStem|EventData|ObjectName)\b')

# three tables that schemas.json lacks, with the columns from Microsoft's reference that the searches use
MORE = {t: {c: 'string' for c in cols.split()} | {'TimeGenerated': 'datetime'} for t, cols in {
    'CommonSecurityLog': 'SourceIP DestinationIP DeviceName DeviceAction RequestURL DestinationHostName FileHash FileName',
    'DnsEvents': 'Name Computer ClientIP', 'AppServiceHTTPLogs': 'UserAgent CsHost CIp CsUriStem CsUriQuery'}.items()}

def one(kind, way):
    d, values = made['kinds'][kind], made['kinds'][kind]['values']
    code = d[way]; asks = re.findall(r'^  \((\w+) \| where \w+ > since \| (.*?) \| project Time', code, re.M)
    db = f'i{os.getpid()}{way}{kind}'; hunts.call('mgmt', f'.create database {db} volatile')
    try:
        want = []
        for table, cond in asks:
            cols = hunts.schema(table, 'xdr' if way == 'defender' else 'sentinel') or MORE.get(table)
            if not cols: return [f'{table}: no such table']
            col = next(c for c in WHERE.findall(cond) if c != 'Ip' and c in cols)
            time = 'Timestamp' if way == 'defender' else 'TimeGenerated'
            value = values[len(values) // 2]
            if kind == 'range': value = value.split('/')[0]
            hit = value.replace(' ', '+') if table == 'W3CIISLog' and kind == 'ua' else value
            if kind == 'ip' and col == 'RemoteIP': hit = '::ffff:' + next(v for v in values if ':' not in v)
            if col in LONG and kind not in ('account',): hit = {'domain': f'https://www.{hit}/x', 'url': f'http://{hit}?a=1', 'file': f'{hit}', 'task': f'{{"TaskName": "\\\\{hit}"}}'}.get(kind, f'a {hit} b') if col not in ('UserAgent', 'csUserAgent') else f'Mozilla/5.0 {hit} z'
            fixed = {}
            if 'DnsQueryResponse' in cond: fixed['ActionType'] = 'DnsQueryResponse'
            if 'ScheduledTask' in cond: fixed['ActionType'] = 'ScheduledTaskCreated'
            if 'EventID in' in cond: fixed['EventID'] = 4698
            ordinary = {'range': '203.0.113.9', 'ip': '203.0.113.9'}.get(kind, 'ordinary text of a normal day')
            def lit(c, t, row):
                v = row.get(c)
                if c == time: return 'ago(1h)'
                if v is None: return {'string': '""', 'dynamic': 'dynamic(null)', 'datetime': 'datetime(null)', 'bool': 'bool(null)'}.get(t, f'{t}(null)')
                return f'dynamic({q(v)})' if t == 'dynamic' else q(v) if t == 'string' else f'{t}({v})'
            need = [c for c in cols]
            lines = [', '.join(f'["{c}"] = {lit(c, cols[c], {**fixed, col: v})}' for c in need) for v in (hit, ordinary)]
            hunts.call('mgmt', f'.set-or-append {table} <| union (print {lines[0]}), (print {lines[1]}) | project ' + ', '.join(f'["{c}"]' for c in need), db)
            want.append((table, hit))
        got = hunts.call('query', code, db)
        problems = [f'{t} didn\'t find {h}' for t, h in want if not any(r['Table'] == t and r['Hit'] for r in got)]
        if len(got) != len(want): problems.append(f'{len(got)} rows, {len(want)} wanted: ' + str([(r['Table'], r['Hit'][:60]) for r in got]))
        return problems
    except RuntimeError as e: return [str(e)[:600]]
    finally: hunts.call('mgmt', f'.drop database {db} ifexists')

jobs = [(k, w) for k in made['kinds'] for w in ('defender', 'sentinel')]
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    for (k, w), p in zip(jobs, pool.map(lambda j: one(*j), jobs)):
        n += 1; bad += bool(p); print('  FAIL' if p else '  ok  ', w, k, *p)
# every value, in the middle of a text. A beginning such as "artex-probe-" also with something behind it
for k, d in made['kinds'].items():
    if k in ('ip', 'range', 'sha256', 'sha1', 'md5', 'app'): continue
    lists = d['lists'].rstrip(); name = re.search(r'^let (\w+) =', lists, re.M)[1]; stems = json.dumps(made['stems'])
    rows = hunts.call('query', f'{lists}\nlet Stems = dynamic({stems});\nprint v = {name} | mv-expand v to typeof(string) | extend t = strcat("x ", v, iff(v in (Stems), "77a ", " "), "y") | where not(t has_any ({name}))')
    alone = hunts.call('query', f'{lists}\nprint v = {name} | mv-expand v to typeof(string) | extend t = strcat("x ", v, " y") | where not(t has v)')
    n += 1; bad += bool(rows or alone); print('  FAIL' if rows or alone else '  ok  ', 'every one of', len(d['values']), k, 'is found in a longer text', [r['v'] for r in rows + alone][:20])
# everything at once, in a workspace that has only one of the tables
hunts.call('mgmt', '.create database iocswhole volatile')
try:
    for t, c, v, time in (('DeviceNetworkEvents', 'RemoteIP', made['kinds']['ip']['values'][0], 'Timestamp'), ('SigninLogs', 'IPAddress', made['kinds']['ip']['values'][0], 'TimeGenerated')):
        cols = hunts.schema(t, 'xdr' if time == 'Timestamp' else 'sentinel')
        empty = {'string': '""', 'dynamic': 'dynamic(null)'}
        hunts.call('mgmt', f'.set-or-append {t} <| print ' + ', '.join(f'["{k}"] = ' + ('ago(1h)' if k == time else q(v) if k == c else empty.get(y, f'{y}(null)')) for k, y in cols.items()), 'iocswhole')
    for w, code in made['whole'].items():
        if w == 'lists': code += 'print n = ' + ' + '.join(f'array_length({x})' for x in re.findall(r'^let (\w+) = dynamic', code, re.M))
        try: r = hunts.call('query', code, 'iocswhole'); good = len(r) == 1
        except RuntimeError as e: r, good = str(e)[:400], False
        n += 1; bad += not good; print('  ok  ' if good else '  FAIL', w, 'with everything in it,', len(code), 'characters, and most tables missing', '' if good else r)
finally: hunts.call('mgmt', '.drop database iocswhole ifexists')
print(f'\n{bad} of {n} FAILED' if bad else f'\nall {n} passed'); sys.exit(1 if bad else 0)
