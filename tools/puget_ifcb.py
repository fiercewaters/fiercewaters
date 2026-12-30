"""Probe NANOOS-listed plankton cameras (IFCB dashboards) for the Puget Sound page: Budd Inlet (HABON) and APL-UW."""
import json, re, time, urllib.request, collections
UA = {'User-Agent': 'glow-forecast research (oceanglow.net)'}
def get(url, t=120):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, 'Origin': 'https://oceanglow.net'}), timeout=t) as r:
            b = r.read().decode('utf-8', 'replace'); print(f'  {url} -> {r.status} {len(b)} B CORS {r.headers.get("Access-Control-Allow-Origin")}', flush=True); return b
    except Exception as e:
        print(f'  {url} -> {e!r}', flush=True); return None
for host in ('https://habon-ifcb.whoi.edu', 'https://ifcbapluw.nanoos.org'):
    print('=====', host)
    page = get(host + '/timeline')
    ds = sorted(set(re.findall(r'dataset=([A-Za-z0-9_\-]+)', page or '')))
    print('datasets', ds)
    for d in (['buddinlet'] if 'habon' in host else []) + [x for x in ds if x != 'buddinlet'][:12]:
        b = get(f'{host}/api/most_recent_bin?dataset={d}')
        print('   ', d, 'most recent', (b or '')[:200])
# Budd Inlet in detail
H, D = 'https://habon-ifcb.whoi.edu', 'buddinlet'
for y0, y1 in (('2023-01-01', '2024-01-01'), ('2024-01-01', '2025-01-01'), ('2025-01-01', '2026-01-01'), ('2026-01-01', '2027-01-01')):
    b = get(f'{H}/{D}/api/feed/temperature/start/{y0}/end/{y1}', 300)
    try:
        j = json.loads(b); days = collections.Counter(x['pid'].split('/')[-1][1:7] for x in j)
        print(D, y0[:4], 'bins', len(j), 'by month', dict(sorted(days.items())))
        if y0.startswith('2026') and j:
            last = sorted(j, key=lambda x: x['pid'])[-1]; print('last bin', last)
            pid = last['pid'].split('/')[-1]
            c = get(f'{H}/{D}/{pid}_class_scores.csv')
            if c: print('classes', c.splitlines()[0][:3000])
            else:
                for x in sorted(j, key=lambda x: x['pid'])[-60::-10]:
                    p = x['pid'].split('/')[-1]; c = get(f'{H}/{D}/{p}_class_scores.csv')
                    if c: print('classes from', p, c.splitlines()[0][:3000]); break
            print('bin meta', get(f'{H}/api/bin/{pid}'))
    except Exception as e: print('feed parse failed', repr(e), (b or '')[:300])
