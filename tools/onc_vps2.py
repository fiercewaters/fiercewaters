"""Patricia Bay profiler CTD (YPVPP): does it reach the surface? Depth and temperature at 10-minute resolution
since the Sep 2 2026 redeployment and for summer 2025, then raw readings in the top 5 m. Prints no token."""
import json, os, re, urllib.parse, urllib.request, urllib.error, datetime as dt, collections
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
def series(a, b, period, rtype, prop):
    out = {}
    d = a
    while d < b:
        e = min(b, d + dt.timedelta(days=10))
        r = get("scalardata/location", locationCode="YPVPP", deviceCategoryCode="CTD", propertyCode=prop,
                dateFrom=iso(d), dateTo=iso(e), resamplePeriod=period, resampleType=rtype, rowLimit=100000)
        if "_error" in r: print("ERR", prop, d, r); d = e; continue
        if not out and d == a:
            print("DEBUG keys", list(r.keys()), "| sensors", len(r.get("sensorData") or []), "| msg", str(r.get("messages") or r.get("message"))[:200])
            for s0 in (r.get("sensorData") or [])[:1]: print("DEBUG data keys", list((s0.get("data") or {}).keys()), {k: str(v)[:80] for k, v in (s0.get("data") or {}).items()})
        for s in r.get("sensorData") or []:
            dd = s.get("data") or {}
            mins = dd.get("minVals") or dd.get("minValues") or dd.get("mins") or dd.get("values") or []
            for t, v in zip(dd.get("sampleTimes") or [], mins):
                if v is not None: out[t] = v
        d = e
    return out
for label, a, b in [("since redeployment", dt.datetime(2026, 9, 2, 21, tzinfo=dt.timezone.utc), dt.datetime(2026, 12, 22, 23, tzinfo=dt.timezone.utc)),
                    ("summer 2025", dt.datetime(2025, 6, 1, tzinfo=dt.timezone.utc), dt.datetime(2025, 8, 6, tzinfo=dt.timezone.utc))]:
    dep = series(a, b, 600, "minMax", "depth")
    print(f"\n=== {label}: {len(dep)} ten-minute depth values")
    byday = collections.defaultdict(list)
    for t, v in dep.items(): byday[t[:10]].append(v)
    shallow_days = 0
    for k in sorted(byday):
        m = min(byday[k]); n5 = sum(1 for v in byday[k] if v < 5)
        shallow_days += n5 > 0
        print("DAY", k, "min depth", round(m, 1), "| 10-min slots above 5 m:", n5, "| slots", len(byday[k]))
    print("days reaching above 5 m:", shallow_days, "of", len(byday))
    last = max(dep) if dep else None; print("last depth value at", last)
    # raw readings in the top 5 m for the last 5 shallow windows
    wins = sorted(t for t, v in dep.items() if v < 5)[-5:]
    for t in wins:
        t0 = dt.datetime.fromisoformat(t.replace("Z", "+00:00"))
        r = get("scalardata/location", locationCode="YPVPP", deviceCategoryCode="CTD", dateFrom=iso(t0 - dt.timedelta(minutes=10)), dateTo=iso(t0 + dt.timedelta(minutes=20)), rowLimit=100000)
        if "_error" in r: print("RAWERR", t, r); continue
        S = {s["propertyCode"]: s.get("data") or {} for s in r.get("sensorData") or []}
        de, te = S.get("depth", {}), S.get("seawatertemperature", {})
        tm = dict(zip(te.get("sampleTimes") or [], te.get("values") or []))
        top = [(round(v, 2), round(tm.get(tt), 3) if tm.get(tt) is not None else None) for tt, v in zip(de.get("sampleTimes") or [], de.get("values") or []) if v is not None and v < 5]
        print("RAW", t, "samples above 5 m:", len(top), "| shallowest:", min(top) if top else None, "| temps at <2 m:", sorted({x[1] for x in top if x[0] < 2})[:6])
