"""Patricia Bay profiler (YPVPP) CTD raw readings: does it reach the surface, how often, and what does it read there?
Also lists archive files and data products for the profiler. Prints no token."""
import json, os, re, urllib.parse, urllib.request, urllib.error, datetime as dt, statistics as st
T = os.environ["ONC_TOKEN"].strip(); B = "https://data.oceannetworks.ca/api/"
def get(path, **p):
    url = B + path + "?" + urllib.parse.urlencode({**p, "token": T})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "glow-forecast research"}), timeout=300) as r:
            return json.loads(re.sub(rb'-?\b(NaN|nan|Infinity)\b', b'null', r.read()))
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "_body": e.read().decode("utf-8", "replace")[:300].replace(T, "***")}
    except Exception as e:
        return {"_error": str(e)[:200]}
iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%S.000Z")
U = dt.timezone.utc
def raw(dev, a, b):
    """depth and temperature pairs (time, depth, temp) for one device, following paging."""
    out = {}; p = dict(deviceCode=dev, dateFrom=iso(a), dateTo=iso(b), rowLimit=100000)
    for _ in range(40):
        r = get("scalardata/device", **p)
        if "_error" in r: print("ERR", dev, a, r); break
        S = {s["propertyCode"]: s.get("data") or {} for s in r.get("sensorData") or []}
        d, t = S.get("depth", {}), S.get("seawatertemperature", {})
        tm = dict(zip(t.get("sampleTimes") or [], t.get("values") or []))
        for k, v in zip(d.get("sampleTimes") or [], d.get("values") or []):
            if v is not None and tm.get(k) is not None: out[k] = (v, tm[k])
        nx = r.get("next")
        if not nx: break
        p = {k: v for k, v in (nx.get("parameters") or {}).items() if k != "token"}
        if not p: break
    return out
def summarize(dev, day):
    a = dt.datetime.combine(day, dt.time(0), U); b = a + dt.timedelta(days=1)
    rows = raw(dev, a, b)
    if not rows: print("DAY", day, dev, "no data"); return
    ks = sorted(rows); dep = [rows[k][0] for k in ks]
    gaps = [(dt.datetime.fromisoformat(ks[i+1][:19]) - dt.datetime.fromisoformat(ks[i][:19])).total_seconds() for i in range(min(len(ks)-1, 200))]
    top = [(k, rows[k][0], rows[k][1]) for k in ks if rows[k][0] < 5]
    # surface visits: runs of samples above 5 m separated by > 20 min
    visits = []
    for k, dd, tt in top:
        t0 = dt.datetime.fromisoformat(k[:19])
        if visits and (t0 - visits[-1]["end"]).total_seconds() < 1200:
            visits[-1]["end"] = t0; visits[-1]["pts"].append((dd, tt))
        else: visits.append({"start": t0, "end": t0, "pts": [(dd, tt)]})
    print("DAY", day, dev, "| samples", len(ks), "| median interval s", st.median(gaps) if gaps else None,
          "| depth min/max", round(min(dep), 2), round(max(dep), 2), "| samples above 5 m", len(top), "| surface visits", len(visits))
    for v in visits:
        sh = [p for p in v["pts"] if p[0] < 3]
        print("   VISIT", v["start"].strftime("%H:%M"), "-", v["end"].strftime("%H:%M"), "UTC | shallowest", round(min(p[0] for p in v["pts"]), 2),
              "| temp 0-3 m median", round(st.median(p[1] for p in sh), 3) if sh else None, "| temp 3-5 m median", round(st.median(p[1] for p in v["pts"] if p[0] >= 3), 3) if any(p[0] >= 3 for p in v["pts"]) else None)
    # also temperature by depth band for the day
    for lo, hi in ((0, 2), (2, 5), (5, 10), (10, 20), (50, 100), (100, 250)):
        sel = [rows[k][1] for k in ks if lo <= rows[k][0] < hi]
        if sel: print("   BAND", f"{lo}-{hi} m", "n", len(sel), "median temp", round(st.median(sel), 3))
print("=== archive files and data products")
for path, p in [("archivefile/device", dict(deviceCode="SBECTD19p7792", dateFrom="2026-12-15T00:00:00.000Z", dateTo="2026-12-22T23:59:00.000Z")),
                ("archivefile/location", dict(locationCode="YPVPP", deviceCategoryCode="CTD", dateFrom="2026-12-15T00:00:00.000Z", dateTo="2026-12-22T23:59:00.000Z")),
                ("dataProducts", dict(locationCode="YPVPP", deviceCategoryCode="CTD"))]:
    r = get(path, **p)
    if isinstance(r, dict) and "_error" in r: print("AF", path, r["_error"], r.get("_body", "")[:150].replace("\n", " ")); continue
    items = r.get("files") if isinstance(r, dict) else r
    print("AF", path, "count", len(items or []))
    for it in (items or [])[:40]: print("   ", json.dumps(it)[:220])
print("\n=== raw CTD readings")
days = [dt.date(2026, 12, d) for d in (17, 18, 19, 20)] + [dt.date(2026, 9, 15), dt.date(2026, 10, 15), dt.date(2026, 11, 15)]
for d in days: summarize("SBECTD19p7792", d)
for d in (dt.date(2026, 6, 15), dt.date(2026, 7, 15), dt.date(2026, 8, 15)): summarize("SBECTD19p6936", d)
