"""Brentwood Bay wind shelter check: inlet profiler float wind speed (ONC YPVPF, hourly average) against
Open-Meteo historical forecast wind at Brentwood Bay, grouped by the forecast wind direction.
Prints a table and the merged hourly CSV (gzip + base64). Prints no token."""
import json, os, re, gzip, base64, io, urllib.parse, urllib.request, urllib.error, datetime as dt, statistics as st
T = os.environ["ONC_TOKEN"].strip()
def onc(**p):
    url = "https://data.oceannetworks.ca/api/scalardata/location?" + urllib.parse.urlencode({**p, "token": T})
    try:
        with urllib.request.urlopen(url, timeout=180) as r:
            return json.loads(re.sub(rb'-?\b(NaN|nan|Infinity)\b', b'null', r.read()))
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "_body": e.read().decode()[:200].replace(T, "***")}
end = dt.date(2026, 12, 9); start = dt.date(2025, 12, 1)
fl = {}
d = start
while d < end:
    n = min(end, dt.date(d.year + d.month // 12, d.month % 12 + 1, 1))
    r = onc(locationCode="YPVPF", deviceCategoryCode="WINDMONITOR", propertyCode="windspeed",
            dateFrom=f"{d}T00:00:00.000Z", dateTo=f"{n}T00:00:00.000Z", resamplePeriod=3600, resampleType="avg", rowLimit=2000)
    if "_error" in r: print("ONC", d, r); d = n; continue
    for s in r.get("sensorData") or []:
        dd = s.get("data") or {}
        for t, v in zip(dd.get("sampleTimes") or [], dd.get("values") or []):
            if v is not None and 0 <= v < 60: fl[t[:13]] = v
    print("ONC", d, len(fl), flush=True); d = n
u = ("https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=48.574&longitude=-123.465"
     f"&start_date={start}&end_date={end}&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=GMT")
om = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "glow-forecast research"}), timeout=120))["hourly"]
rows = []
for t, s, di in zip(om["time"], om["wind_speed_10m"], om["wind_direction_10m"]):
    k = t[:13]
    if k in fl and s is not None and di is not None: rows.append((k, s, di, fl[k]))
print("matched hours", len(rows))
names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
def sec(di): return names[int(((di + 22.5) % 360) // 45)]
for lo in (3, 5):
    print(f"--- forecast wind >= {lo} m/s")
    print("sector  hours  fcst_med  float_med  ratio_med")
    for nm in names:
        g = [r for r in rows if sec(r[2]) == nm and r[1] >= lo]
        if len(g) < 10: print(f"{nm:6} {len(g):6}"); continue
        print(f"{nm:6} {len(g):6}  {st.median(r[1] for r in g):8.2f}  {st.median(r[3] for r in g):9.2f}  {st.median(r[3]/r[1] for r in g):9.2f}")
buf = io.StringIO(); buf.write("hour_utc,fcst_speed,fcst_dir,float_speed\n")
for r in rows: buf.write(f"{r[0]},{r[1]},{r[2]},{r[3]:.3f}\n")
b = base64.b64encode(gzip.compress(buf.getvalue().encode())).decode()
for i in range(0, len(b), 76): print("B64_wind " + b[i:i+76])
