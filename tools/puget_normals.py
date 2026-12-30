"""SalishSeaCast model normals for the Port Gamble Bay cell (gridY 133, gridX 243, 0.5 m), same method as Brentwood Bay's.
One sample every 121 hours from 2007 (so the hour of day drifts through the day), native model units.
Writes research/puget-sound/ssc_pg_samples.csv and ssc_model_climatology.json, and prints a summary."""
import json, os, time, urllib.request
import numpy as np, pandas as pd, io
SSC = 'https://salishsea.eos.ubc.ca/erddap/griddap/'
CELL = '[0][133][243]'
OUT = 'research/puget-sound'; os.makedirs(OUT, exist_ok=True)
def get(url):
    for k in range(4):
        try:
            t = time.time()
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'glow-forecast research (oceanglow.net)'}), timeout=3000) as r:
                b = r.read().decode()
            print(f'  {url[:140]} {len(b)} B {time.time()-t:.0f}s', flush=True); return b
        except Exception as e:
            print('retry', k, repr(e), flush=True); time.sleep(30)
    raise RuntimeError(url)
frames = []
for ds, vs in (('ubcSSg3DPhysicsFields1hV21-11', ['temperature', 'salinity']), ('ubcSSg3DBiologyFields1hV21-11', ['diatoms', 'flagellates'])):
    for y in range(2007, 2027):
        q = ','.join(f'{v}[({y}-01-01T00:30:00Z):121:({y}-12-31T23:30:00Z)]{CELL}' for v in vs)
        if y == 2026: q = q.replace('2026-12-31T23:30:00Z', 'last')
        try: b = get(SSC + ds + '.csv?' + q)
        except Exception as e: print(ds, y, 'failed', e); continue
        df = pd.read_csv(io.StringIO(b), skiprows=[1])
        frames.append(df[['time'] + vs])
raw = pd.concat(frames).groupby('time', as_index=False).first()
raw['time'] = pd.to_datetime(raw.time).dt.tz_localize(None)
raw.to_csv(f'{OUT}/ssc_pg_samples.csv', index=False, float_format='%.4f')
print('samples', len(raw), raw.time.min(), raw.time.max())
PS = [10, 25, 50, 75, 90]
li = np.array([(pd.Timestamp(2024, d.month, d.day) - pd.Timestamp(2024, 1, 1)).days for d in raw.time])
def smooth(a, w=15):
    ext = np.concatenate([a[-w:], a, a[:w]]); return np.convolve(ext, np.ones(w) / w, mode='same')[w:-w]
clim = {'source': {
    'location': 'SalishSeaCast nowcast-green v202111, cell gridY 133 gridX 243 (47.8452 N, 122.5775 W, 6.5 m deep, 0.19 km from the Port Gamble Bay forecast point), 0.5 m',
    'period': f'{raw.time.min().date()} to {raw.time.max().date()}, one hourly value every 121 hours ({len(raw)} samples; hour of day cycles through the day)',
    'index': '366 values; index 0 = Jan 1, 59 = Feb 29, 365 = Dec 31 (leap-year calendar)',
    'method': 'For each calendar day pool samples within +/-10 days across years, take p10-p90, smooth with a 15-day circular running mean (as Brentwood Bay). Native model units. Use only to score live SalishSeaCast values at this cell.',
    'units': {'temp_ct_native': 'deg C conservative temperature', 'salinity_sr_native': 'g/kg reference salinity', 'diatoms': 'mmol N m-3', 'flagellates': 'mmol N m-3'}}}
for v, key in (('temperature', 'temp_ct_native'), ('salinity', 'salinity_sr_native'), ('diatoms', 'diatoms'), ('flagellates', 'flagellates')):
    s = raw[v].values.astype(float); out = {f'p{p}': np.zeros(366) for p in PS}; n = np.zeros(366, int)
    for i in range(366):
        dd = np.minimum(np.abs(li - i), 366 - np.abs(li - i)); x = s[(dd <= 10) & np.isfinite(s)]; n[i] = len(x)
        for p, val in zip(PS, np.percentile(x, PS)): out[f'p{p}'][i] = val
    for p in PS: out[f'p{p}'] = smooth(out[f'p{p}'])
    for i in range(366):
        for a, b in zip(PS, PS[1:]):
            if out[f'p{b}'][i] <= out[f'p{a}'][i]: out[f'p{b}'][i] = out[f'p{a}'][i] + 1e-3
    clim[key] = {k: [round(float(x), 4) for x in arr] for k, arr in out.items()}; clim[key]['n'] = n.tolist()
    print(key, 'p50 on Jan 15/Apr 15/Jul 15/Oct 15:', [round(clim[key]['p50'][i], 3) for i in (14, 105, 196, 288)],
          'p10-p90 Jul 15:', round(clim[key]['p10'][196], 3), round(clim[key]['p90'][196], 3), 'min n', n.min())
json.dump(clim, open(f'{OUT}/ssc_model_climatology.json', 'w'), separators=(',', ':'))
# Where does today's model value sit?
last = raw.dropna(subset=['temperature']).iloc[-1]
i = (pd.Timestamp(2024, last.time.month, last.time.day) - pd.Timestamp(2024, 1, 1)).days
print('latest sample', last.time, 'T', round(last.temperature, 2), 'normals p10/p50/p90', [clim['temp_ct_native'][p][i] for p in ('p10', 'p50', 'p90')])
print('B64START'); import base64, gzip; print(base64.b64encode(gzip.compress(open(f'{OUT}/ssc_model_climatology.json','rb').read())).decode()); print('B64END')
print('S64START'); print(base64.b64encode(gzip.compress(open(f'{OUT}/ssc_pg_samples.csv','rb').read())).decode()); print('S64END')
