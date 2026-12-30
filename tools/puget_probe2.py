"""Second probe: buoy series near Port Gamble vs SalishSeaCast surface temperature. Prints everything to the log."""
import json, math, time, urllib.request, urllib.parse
UA = {'User-Agent': 'glow-forecast research (oceanglow.net)'}
SSC = 'https://salishsea.eos.ubc.ca/erddap/griddap/'
NWEM = 'https://nwem.apl.uw.edu/erddap/tabledap/'
def get(url, timeout=3000, headers=None):
    t = time.time(); req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        b = r.read().decode('utf-8', 'replace'); h = dict(r.headers)
    print(f'  GET {url[:150]} -> {len(b)} B {time.time()-t:.0f}s', flush=True); return b, h
def rows(text):
    l = text.strip().splitlines(); h = l[0].split(','); return [dict(zip(h, x.split(','))) for x in l[2:]]
def daily(rs, col):
    d = {}
    for r in rs:
        try: v = float(r[col])
        except (ValueError, KeyError): continue
        if math.isfinite(v): d.setdefault(r['time'][:10], []).append(v)
    return {k: sum(v)/len(v) for k, v in d.items()}
def stats(name, pairs):
    if len(pairs) < 5: print(name, 'pairs', len(pairs)); return
    n = len(pairs); a = [p[0] for p in pairs]; b = [p[1] for p in pairs]; ma, mb = sum(a)/n, sum(b)/n
    r = sum((x-ma)*(y-mb) for x, y in pairs)/math.sqrt(sum((x-ma)**2 for x in a)*sum((y-mb)**2 for y in b))
    print(f'{name}: n {n} mean model {ma:.2f} buoy {mb:.2f} bias {ma-mb:+.2f} C r {r:.2f}')
    by = {}
    for (x, y), m in zip(pairs, [p[2] for p in pairs]): by.setdefault(m, []).append(x-y)
    print('   bias by month', {k: round(sum(v)/len(v), 2) for k, v in sorted(by.items())})

buoys = {}
for ds in ('orca3_surfctd', 'npby1_surfctd'):
    try:
        q = 'time,latitude,longitude,depth,sea_water_temperature&time>=2025-01-01T00:00:00Z'
        b, h = get(NWEM + ds + '.csv?' + urllib.parse.quote(q, safe='=&,'), headers={'Origin': 'https://oceanglow.net'})
        print(ds, 'CORS', h.get('Access-Control-Allow-Origin'))
        rs = rows(b); print(ds, 'rows', len(rs), 'first', rs[0], 'last', rs[-1])
        dd = daily(rs, 'sea_water_temperature'); buoys[ds] = dd
        months = {}
        for k in dd: months[k[:7]] = months.get(k[:7], 0) + 1
        print(ds, 'days per month', months)
        print(ds, 'last 10 days', {k: round(dd[k], 2) for k in sorted(dd)[-10:]})
    except Exception as e: print(ds, 'failed', repr(e))

# Port Townsend CO-OPS: last 31 days, to check the odd 12.6 C reading
try:
    b, _ = get('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?station=9444900&product=water_temperature&begin_date=20261129&end_date=20261230&units=metric&time_zone=gmt&format=json&interval=h&application=oceanglow')
    d = json.loads(b).get('data', []); dd = {}
    for x in d:
        try: dd.setdefault(x['t'][:10], []).append(float(x['v']))
        except ValueError: pass
    print('PortTownsend daily', {k: round(sum(v)/len(v), 2) for k, v in sorted(dd.items())})
except Exception as e: print('PT failed', repr(e))

# SSC cells: Port Gamble (133,243), Hansville (149,243); Point Wells buoy ~47.7615,-122.3972: find its cell from a small grid box
cells = {'pg': (133, 243), 'hv': (149, 243)}
try:
    b, _ = get(SSC + 'ubcSSnBathymetryV21-08.csv?latitude[90:1:130][240:1:300],longitude[90:1:130][240:1:300],bathymetry[90:1:130][240:1:300]')
    best = None
    for r in rows(b):
        try: la, lo, dep = float(r['latitude']), float(r['longitude']), float(r['bathymetry'])
        except ValueError: continue
        if not dep > 0: continue
        d = math.hypot((la-47.7615)*111.2, (lo+122.3972)*75)
        if best is None or d < best[0]: best = (d, int(r['gridY']), int(r['gridX']), dep)
    print('Point Wells cell', best); cells['pw'] = best[1:3]
except Exception as e: print('pw cell failed', repr(e))
ssc = {k: {} for k in cells}
for k, (y, x) in cells.items():
    try:
        b, _ = get(SSC + f'ubcSSg3DPhysicsFields1hV21-11.csv?temperature[(2025-01-01T12:30:00Z):48:(2026-12-28T12:30:00Z)][0][{y}][{x}]')
        for r in rows(b):
            try: ssc[k][r['time'][:10]] = float(r['temperature'])
            except ValueError: pass
        print(k, 'model days', len(ssc[k]))
    except Exception as e: print(k, 'ssc failed', repr(e))
for k, ds in (('hv', 'orca3_surfctd'), ('pw', 'npby1_surfctd')):
    bd = buoys.get(ds, {}); pairs = [(ssc[k][d], bd[d], d[5:7]) for d in ssc[k] if d in bd]
    stats(f'model {k} vs {ds}', pairs)
    pairs = [(ssc['pg'][d], bd[d], d[5:7]) for d in ssc['pg'] if d in bd]
    stats(f'model PortGamble cell vs {ds}', pairs)
pg = ssc['pg']
by = {}
for d, v in pg.items(): by.setdefault(d[:7], []).append(v)
print('model PG monthly mean CT', {k: round(sum(v)/len(v), 2) for k, v in sorted(by.items())})
for o in ('hv', 'pw'):
    dif = [pg[d]-ssc[o][d] for d in pg if d in ssc[o]]
    if dif: print(f'model PG minus model {o}: {sum(dif)/len(dif):+.2f} C')
print('CSV date,pg,hv,pw,orca3,npby1')
for d in sorted(pg):
    print('CSV', d, round(pg[d], 3), ssc['hv'].get(d, ''), ssc.get('pw', {}).get(d, ''), round(buoys.get('orca3_surfctd', {}).get(d, float('nan')), 3), round(buoys.get('npby1_surfctd', {}).get(d, float('nan')), 3), sep=',')
