#!/usr/bin/env python3
"""Run the hunts on Microsoft's own Kusto engine, against rows planted for the purpose.

  python3 tests/hunts/run.py                 every case in this folder, three at a time
  python3 tests/hunts/run.py CASE.json ...   only these, and print what came back
  python3 tests/hunts/run.py --schema TABLE  the columns a table gets here (add --xdr for the Defender XDR list)

It needs the Kusto emulator, which Microsoft publishes as a container. README.md in this folder says how to start it.
The address is http://127.0.0.1:8080, or what the variable KUSTO holds.

A case is one JSON file:
{
  "about": "one sentence: what this case shows",
  "query": "after-cut",                      the id of one query in data/queries*.txt
  "platform": "sentinel" | "xdr",            which column list wins when a table exists in both (default sentinel)
  "fill": {"HUNT_START": "2026-12-19", "HUNT_END": "2026-12-21"},     values for {{NAME}} in the query
  "rows": {"TableName": [{"Column": value}]},                          the planted rows. A row may set any column of the table
  "extra_columns": {"TableName": {"Col": "type"}},                     only for columns that a real workspace has and the reference lacks
  "expect": {"count": 5,                                               optional: exactly this many rows come back
             "contains": [{"OperationName": "..."}],                   each must match a row: every key equal, compared as text
             "absent":   [{"Caller": "ordinary@contoso.com"}]}         none may match a row
}
The query runs as the site shows it, with the lines for the time window in front. Every case gets a database of its own, which is dropped afterwards.
The column lists are in schemas.json. They come from Microsoft's reference pages for the tables and from the Azure-Sentinel repository.
"""
import concurrent.futures, glob, json, os, re, sys, time, urllib.error, urllib.request

KUSTO = os.environ.get('KUSTO', 'http://127.0.0.1:8080')
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(os.path.join(HERE, '..', '..'))
WINDOW = 'let hunt_window_start = datetime({{HUNT_START}});\nlet hunt_window_end = datetime({{HUNT_END}});\n'
SCHEMAS = json.load(open(os.path.join(HERE, 'schemas.json'), encoding='utf-8'))


def call(kind, csl, db='NetDefaultDB'):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    request = urllib.request.Request(f'{KUSTO}/v1/rest/{kind}', json.dumps({'db': db, 'csl': csl}).encode(), {'Content-Type': 'application/json'})
    for attempt in range(8):
        try:
            table = json.load(opener.open(request, timeout=180))['Tables'][0]
            break
        except urllib.error.HTTPError as e:
            body = e.read().decode(errors='replace')
            if e.code == 429 and attempt < 7:      # the engine is busy with other runs: wait and ask again
                time.sleep(2 + attempt * 2)
                continue
            try: message = json.loads(body)['error'].get('@message') or json.loads(body)['error'].get('message') or body
            except Exception: message = body
            raise RuntimeError(message[:1500])
    return [dict(zip([c['ColumnName'] for c in table['Columns']], row)) for row in table['Rows']]


def schema(table, platform='sentinel'):
    other = 'xdr' if platform == 'sentinel' else 'sentinel'
    return SCHEMAS[platform].get(table) or SCHEMAS[other].get(table)


def site_query(qid):
    for f in sorted(glob.glob(os.path.join(SITE, 'data', 'queries*.txt'))):
        for part in re.split(r'(?m)^### ', open(f, encoding='utf-8').read())[1:]:
            head, _, body = part.partition('\n')
            if head.split('|')[0].strip() == qid:
                body = body.strip('\n')
                return (WINDOW if 'hunt_window_' in body else '') + body
    raise RuntimeError(f'no query with the id {qid} in data/queries*.txt')


def run(path):
    """Returns (problems, rows). No problems means that the case passed."""
    case = json.load(open(path, encoding='utf-8'))
    platform, fill, extra, bad = case.get('platform', 'sentinel'), case.get('fill', {}), case.get('extra_columns', {}), []
    db = 't%d_%d' % (os.getpid(), time.time_ns() % 10 ** 12)
    call('mgmt', f'.create database {db} volatile')
    try:
        for table, rows in case.get('rows', {}).items():
            cols = dict(schema(table, platform) or {})
            for k, v in extra.get(table, {}).items(): cols.setdefault(k, v)
            if not cols: return [f'{table}: no column list in schemas.json, and the case gives none in extra_columns'], None
            for row in rows:
                for k in row:
                    if k not in cols: bad.append(f'{table}: a planted row sets a column the table does not have: {k}')
            call('mgmt', f'.create table {table} (' + ', '.join(f"['{k}']:{v}" for k, v in cols.items()) + ')', db)
            call('mgmt', f".create table {table} ingestion json mapping 'm' '" + json.dumps([{'column': c, 'Properties': {'Path': "$['" + c + "']"}} for c in cols]).replace("'", "\\'") + "'", db)
            for i in range(0, len(rows), 400):
                call('mgmt', f".ingest inline into table {table} with (format='multijson', ingestionMappingReference='m') <|\n" + '\n'.join(json.dumps(r) for r in rows[i:i + 400]), db)
            got = call('query', f'{table} | count', db)[0]['Count']
            if got != len(rows): bad.append(f'{table}: {len(rows)} rows planted, {got} arrived')
        text = site_query(case['query'])
        missing = sorted({m for m in re.findall(r'\{\{(\w+)\}\}', text) if m not in fill})
        if missing: return bad + ['no value in "fill" for ' + ', '.join(missing)], None
        text = re.sub(r'\{\{(\w+)\}\}', lambda m: str(fill[m.group(1)]), text)
        try: rows = call('query', text, db)
        except RuntimeError as e: return bad + ['the query failed: ' + str(e)[:300]], None
    finally:
        try: call('mgmt', f'.drop database {db} ifexists')
        except Exception: pass
    expect = case.get('expect', {})
    hit = lambda want, row: all(str(row.get(k)) == str(v) for k, v in want.items())
    if 'count' in expect and len(rows) != expect['count']: bad.append(f"{len(rows)} rows came back, expected {expect['count']}")
    for want in expect.get('contains', []):
        if not any(hit(want, r) for r in rows): bad.append('no row matches ' + json.dumps(want))
    for want in expect.get('absent', []):
        if any(hit(want, r) for r in rows): bad.append('a row matches ' + json.dumps(want) + ', and none should')
    return bad, rows


def main():
    args = sys.argv[1:]
    if args[:1] == ['--schema']:
        cols = schema(args[1], 'xdr' if '--xdr' in args else 'sentinel')
        if not cols: raise SystemExit('no column list for ' + args[1])
        return print(', '.join(f'{k}:{v}' for k, v in cols.items()))
    try: call('mgmt', '.show version')
    except Exception as e: raise SystemExit(f'No Kusto engine answers at {KUSTO} ({str(e)[:120]}). README.md in this folder says how to start one.')
    paths = args or sorted(f for f in glob.glob(os.path.join(HERE, '*.json')) if os.path.basename(f) != 'schemas.json')
    failed = 0

    def one(path):
        try: return path, run(path)
        except Exception as e: return path, ([f'{type(e).__name__}: {str(e)[:300]}'], None)
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for path, (bad, rows) in pool.map(one, paths):
            name = os.path.basename(path)[:-5]
            if args and rows is not None: print(json.dumps(rows, indent=1, default=str))
            if bad:
                failed += 1
                print('FAIL', name)
                for b in bad: print('    ', b)
            elif args: print('PASS', name)
    print(f'{len(paths) - failed} of {len(paths)} cases passed' if failed else f'all {len(paths)} cases passed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
