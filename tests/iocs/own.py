#!/usr/bin/env python3
"""Run the search that somebody's own list becomes on Microsoft's own Kusto engine, against planted rows.

  node tests/iocs/own-make.mjs > /tmp/own-kql.json && python3 tests/iocs/own.py /tmp/own-kql.json

It needs the emulator, see tests/hunts/README.md. For every type and every table, a row with the value, an ordinary row and a row
from after the window are planted. Only the first may come back.
"""
import concurrent.futures, importlib.util, json, os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('hunts', os.path.join(here, '..', 'hunts', 'run.py')); hunts = importlib.util.module_from_spec(spec); spec.loader.exec_module(hunts)
made, bad, n, q = json.load(open(sys.argv[1], encoding='utf-8')), 0, 0, lambda s: json.dumps(str(s))
# tables that schemas.json lacks, with the columns from Microsoft's reference that the searches use
MORE = {t: {c: 'string' for c in cols.split()} for t, cols in {
    'CommonSecurityLog': 'SourceIP DestinationIP DeviceName DeviceAction RequestURL DestinationHostName FileHash FileName', 'DnsEvents': 'Name Computer ClientIP', 'AppServiceHTTPLogs': 'UserAgent CsHost CIp CsUriStem CsUriQuery',
    'EmailEvents': 'SenderFromAddress SenderMailFromAddress RecipientEmailAddress Subject', 'DeviceLogonEvents': 'RemoteDeviceName DeviceName AccountName', 'IdentityLogonEvents': 'DeviceName AccountUpn Application'}.items()}
EXACT = {'ip', 'range', 'email', 'account', 'person', 'app', 'sp', 'mi', 'key', 'computer', 'sha256', 'sha1', 'md5'}
ASK = re.compile(r'^  \((\w+) \| where \w+ > since \| (.*?) \| project Time = .*?\)(?:,)?$', re.M)

def one(kind, way):
    d = made['kinds'][kind]; code = d[way]; asks = ASK.findall(code); time = 'Timestamp' if way == 'defender' else 'TimeGenerated'
    if not asks: return ['no table is searched']
    db = f'o{os.getpid()}{way}{kind}'; hunts.call('mgmt', f'.create database {db} volatile')
    try:
        want = 0
        for table, cond in asks:
            cols = {**(hunts.schema(table, 'xdr' if way == 'defender' else 'sentinel') or MORE.get(table) or {}), time: 'datetime'}
            if len(cols) < 2: return [f'{table}: no such table']
            # every column that the condition compares with the list gets a row of its own
            used = [c for c in dict.fromkeys(re.findall(r'\b\w+\b', cond)) if c in cols and c not in ('ActionType', 'EventID', 'csUriQuery', 'CsUriQuery')]
            if not used: return [f'{table}: the condition names no column of the table: {cond}']
            fixed = {'ActionType': 'DnsQueryResponse'} if 'DnsQueryResponse' in cond else {'ActionType': 'ScheduledTaskCreated'} if 'ScheduledTask' in cond else {'EventID': 4698} if 'EventID in' in cond else {}
            for col in used:
                v = d['values'][0].split('/')[0] if kind == 'range' else d['values'][0]
                hit = v if kind in EXACT and 'has' not in cond else f'x {v} y'
                if table in ('W3CIISLog', 'AppServiceHTTPLogs') and kind == 'ua': hit = hit.replace(' ', '+')
                def lit(c, row, when):
                    t, x = cols[c], row.get(c)
                    if c == time: return when
                    if x is None: return {'string': '""', 'dynamic': 'dynamic(null)'}.get(t, f'{t}(null)')
                    return f'dynamic({json.dumps({"id": x})})' if t == 'dynamic' else q(x) if t == 'string' else f'{t}({x})'
                other = '203.0.113.9' if kind in ('ip', 'range') else 'ordinary text of a normal day'
                rows = [', '.join(f'["{c}"] = {lit(c, {**fixed, col: x}, when)}' for c in cols) for x, when in ((hit, 'ago(1h)'), (other, 'ago(1h)'), (hit, 'now() + 2d'))]
                hunts.call('mgmt', f'.set-or-append {table} <| union ' + ', '.join(f'(print {r})' for r in rows) + ' | project ' + ', '.join(f'["{c}"]' for c in cols), db)
                want += 1
        got = hunts.call('query', code, db); tables = {r['Table'] for r in got}
        p = [f'{t} found nothing' for t, _ in asks if t not in tables]
        if len(got) != want or not all(r['Hit'] for r in got): p.append(f'{len(got)} rows, {want} wanted: ' + str([(r['Table'], r['Hit'][:50]) for r in got]))
        return p
    except RuntimeError as e: return [str(e)[:600]]
    finally: hunts.call('mgmt', f'.drop database {db} ifexists')

jobs = [(k, w) for k in made['kinds'] for w in ('defender', 'sentinel')]
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    for (k, w), p in zip(jobs, pool.map(lambda j: one(*j), jobs)):
        n += 1; bad += bool(p); print('  FAIL' if p else '  ok  ', w, k, *p)
for w, code in made['whole'].items():
    db = f'o{os.getpid()}{w}whole'; hunts.call('mgmt', f'.create database {db} volatile')
    try:
        t, c, time = ('DeviceNetworkEvents', 'RemoteIP', 'Timestamp') if w == 'defender' else ('SigninLogs', 'IPAddress', 'TimeGenerated'); cols = hunts.schema(t, 'xdr' if w == 'defender' else 'sentinel')
        hunts.call('mgmt', f'.set-or-append {t} <| print ' + ', '.join(f'["{k}"] = ' + ('ago(1h)' if k == time else q('45.9.1.2') if k == c else {'string': '""', 'dynamic': 'dynamic(null)'}.get(y, f'{y}(null)')) for k, y in cols.items()), db)
        try: r = hunts.call('query', code, db); good = len(r) == 1
        except RuntimeError as e: r, good = str(e)[:500], False
    finally: hunts.call('mgmt', f'.drop database {db} ifexists')
    n += 1; bad += not good; print('  ok  ' if good else '  FAIL', w, 'with every type in it, and only one of the tables there', '' if good else r)
print(f'\n{bad} of {n} FAILED' if bad else f'\nall {n} passed'); sys.exit(1 if bad else 0)
