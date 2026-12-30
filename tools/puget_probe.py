"""One-off probe for the Puget Sound (Port Gamble Bay) page: which live water sources exist and how they compare.
Prints results to the job log and writes research/puget-sound/*.csv. Uses only the standard library."""
import csv, io, json, math, os, time, urllib.request, urllib.error

PG = (47.845, -122.58)          # Port Gamble Bay
HV = (47.9078, -122.6279)       # ORCA3 Hansville buoy
SSC = 'https://salishsea.eos.ubc.ca/erddap/griddap/'
NWEM = 'https://nwem.apl.uw.edu/erddap/tabledap/'
OUT = 'research/puget-sound'
os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'glow-forecast research (oceanglow.net)'}

def get(url, timeout=900, headers=None):
    t = time.time()
    req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read().decode('utf-8', 'replace'); h = dict(r.headers)
    print(f'  GET {url[:160]} -> {len(body)} B in {time.time()-t:.1f}s')
    return body, h

def km(a, b):
    la = math.radians((a[0] + b[0]) / 2)
    return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * math.cos(la))

def rows(text):
    lines = text.strip().splitlines()
    head = lines[0].split(',')
    return [dict(zip(head, l.split(','))) for l in lines[2:]]

def section(name): print('\n=====', name, '=====', flush=True)

# 1. SalishSeaCast grid near Port Gamble
section('SalishSeaCast grid')
try:
    q = 'latitude[0:1:897][0:1:397],longitude[0:1:897][0:1:397],bathymetry[0:1:897][0:1:397]'
    body, _ = get(SSC + 'ubcSSnBathymetryV21-08.csv?' + q)
    g = rows(body)
    pts = []
    for r in g:
        try: lat, lon, dep = float(r['latitude']), float(r['longitude']), float(r['bathymetry'])
        except ValueError: continue
        pts.append((int(r['gridY']), int(r['gridX']), lat, lon, dep))
    print('cells', len(pts), 'lat range', min(p[2] for p in pts), max(p[2] for p in pts))
    for name, ref in (('PortGamble', PG), ('Hansville', HV)):
        near = sorted((km(ref, (p[2], p[3])), p) for p in pts)[:8]
        for d, p in near: print(f'{name}: gridY {p[0]} gridX {p[1]} lat {p[2]:.4f} lon {p[3]:.4f} depth {p[4]} m  {d:.2f} km')
    b = [p for p in pts if 337 == p[0] and 202 == p[1]]; print('Brentwood cell check', b)
    wet = lambda ref: min(((km(ref, (p[2], p[3])), p) for p in pts if p[4] and p[4] > 0), key=lambda x: x[0])[1]
    pgc, hvc = wet(PG), wet(HV)
    print('nearest wet: PG', pgc, 'HV', hvc)
    json.dump({'pg': pgc, 'hv': hvc}, open(f'{OUT}/ssc_cells.json', 'w'))
except Exception as e:
    print('grid failed', repr(e)); pgc = hvc = None

# 2. ORCA3 Hansville surface CTD: coverage, latest, CORS
section('ORCA3 Hansville surface CTD')
hv_daily = {}
try:
    body, h = get(NWEM + 'orca3_surfctd.csv?time,sea_water_temperature&time>=2025-01-01', headers={'Origin': 'https://oceanglow.net'})
    print('CORS header:', h.get('Access-Control-Allow-Origin'))
    rs = rows(body)
    print('n', len(rs), 'first', rs[0] if rs else None, 'last', rs[-1] if rs else None)
    for r in rs:
        try: v = float(r['sea_water_temperature'])
        except ValueError: continue
        hv_daily.setdefault(r['time'][:10], []).append(v)
    with open(f'{OUT}/orca3_surface_daily.csv', 'w') as f:
        f.write('date,temp_c,n\n')
        for d in sorted(hv_daily): f.write(f'{d},{sum(hv_daily[d])/len(hv_daily[d]):.3f},{len(hv_daily[d])}\n')
    months = {}
    for d in hv_daily: months[d[:7]] = months.get(d[:7], 0) + 1
    print('days per month', months)
except Exception as e:
    print('orca3 failed', repr(e))
for ds in ('orca3_L1_profiles', 'npby1_surfctd', 'npby1_L1_profiles'):
    try:
        body, h = get(NWEM + ds + '.csv?time&orderByMax(%22time%22)')
        print(ds, 'latest', body.strip().splitlines()[-1])
    except Exception as e: print(ds, 'failed', repr(e))

# 3. NOAA CO-OPS water temperature stations within 60 km
section('NOAA CO-OPS water temperature')
try:
    body, _ = get('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=watertemp')
    st = json.loads(body)['stations']
    near = sorted((km(PG, (s['lat'], s['lng'])), s) for s in st)[:8]
    for d, s in near:
        try:
            b2, h2 = get(f"https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?station={s['id']}&product=water_temperature&date=latest&units=metric&time_zone=gmt&format=json&application=oceanglow", 60, {'Origin': 'https://oceanglow.net'})
            j = json.loads(b2); last = j.get('data', [{}])[-1] if 'data' in j else j.get('error')
        except Exception as e: last = repr(e); h2 = {}
        print(f"{s['id']} {s['name']} {d:.1f} km latest {last} CORS {h2.get('Access-Control-Allow-Origin')}")
except Exception as e:
    print('coops failed', repr(e))

# 4. SalishSeaCast surface temperature at both cells, every 2 days of 2026 (compare with Hansville buoy)
section('SalishSeaCast vs Hansville')
if pgc and hvc:
    y0, y1 = sorted((pgc[0], hvc[0])); x0, x1 = sorted((pgc[1], hvc[1]))
    try:
        q = f'temperature[(2026-03-01T12:30:00Z):48:(2026-12-28T12:30:00Z)][0][{y0}:{y1}][{x0}:{x1}]'
        body, _ = get(SSC + 'ubcSSg3DPhysicsFields1hV21-11.csv?' + q, 3000)
        rs = rows(body); m = {}
        for r in rs:
            key = (int(r['gridY']), int(r['gridX']))
            if key in ((pgc[0], pgc[1]), (hvc[0], hvc[1])):
                try: m.setdefault(r['time'][:10], {})['pg' if key == (pgc[0], pgc[1]) else 'hv'] = float(r['temperature'])
                except ValueError: pass
        pairs = []
        with open(f'{OUT}/ssc_vs_orca3_2026.csv', 'w') as f:
            f.write('date,ssc_pg_ct,ssc_hv_ct,orca3_hv_c\n')
            for d in sorted(m):
                o = hv_daily.get(d); o = sum(o)/len(o) if o else None
                f.write(f"{d},{m[d].get('pg','')},{m[d].get('hv','')},{'' if o is None else round(o,3)}\n")
                if o is not None and 'hv' in m[d]: pairs.append((m[d]['hv'], o, m[d].get('pg')))
        if pairs:
            n = len(pairs); bias = sum(a - b for a, b, _ in pairs) / n
            ma = sum(a for a, _, _ in pairs)/n; mb = sum(b for _, b, _ in pairs)/n
            cov = sum((a-ma)*(b-mb) for a, b, _ in pairs); va = sum((a-ma)**2 for a, _, _ in pairs); vb = sum((b-mb)**2 for _, b, _ in pairs)
            print(f'pairs {n} model-minus-buoy bias {bias:.2f} C, r {cov/math.sqrt(va*vb):.2f}')
            pp = [(c, a) for a, _, c in pairs if c is not None]
            if pp: print(f'PG cell minus HV cell mean {sum(c-a for c,a in pp)/len(pp):.2f} C')
    except Exception as e:
        print('ssc series failed', repr(e))
