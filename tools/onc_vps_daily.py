"""Patricia Bay profiler (YPVPP) CTD: one row per day with the median temperature and salinity in the top of each cast
(5.5-8 m), from 10-second averages by device. Usage: onc_vps_daily.py DEVICE START END  (dates YYYY-MM-DD, END exclusive).
With 'live' as the only argument, tests the location query a forecast could use. Prints no token."""
import json, os, re, sys, time, urllib.parse, urllib.request, urllib.error, datetime as dt, statistics as st
T = os.environ["ONC_TOKEN"].strip(); B = "https://data.oceannetworks.ca/api/"
def get(path, **p):
    url = B + path + "?" + urllib.parse.urlencode({**p, "token": T})
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "glow-forecast research"}), timeout=300) as r:
                raw = r.read(); return json.loads(re.sub(rb'-?\b(NaN|nan|Infinity)\b', b'null', raw)), len(raw)
        except urllib.error.HTTPError as e:
            if e.code < 500: return {"_error": e.code, "_body": e.read().decode("utf-8", "replace")[:300].replace(T, "***")}, 0
        except Exception as e:
            err = str(e)[:200]
        time.sleep(5 * (k + 1))
    return {"_error": "retries"}, 0
iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%S.000Z")
def pairs(r):
    S = {s["propertyCode"]: s.get("data") or {} for s in r.get("sensorData") or []}
    out = {}
    cols = {k: dict(zip(v.get("sampleTimes") or [], v.get("values") or [])) for k, v in S.items()}
    for t, d in (cols.get("depth") or {}).items():
        if d is None: continue
        out[t] = (d, cols.get("seawatertemperature", {}).get(t), cols.get("salinity", {}).get(t))
    return out
med = lambda xs: round(st.median(xs), 3) if xs else ""
if sys.argv[1] == "live":
    for label, p in [("loc 10s avg 2 days", dict(locationCode="YPVPP", deviceCategoryCode="CTD", propertyCode="seawatertemperature,depth", dateFrom="2026-12-19T00:00:00.000Z", dateTo="2026-12-21T00:00:00.000Z", resamplePeriod=10, resampleType="avg", rowLimit=100000)),
                     ("loc 60s avg 2 days", dict(locationCode="YPVPP", deviceCategoryCode="CTD", propertyCode="seawatertemperature,depth", dateFrom="2026-12-19T00:00:00.000Z", dateTo="2026-12-21T00:00:00.000Z", resamplePeriod=60, resampleType="avg", rowLimit=100000)),
                     ("dev 10s avg 2 days", dict(deviceCode="SBECTD19p7792", dateFrom="2026-12-19T00:00:00.000Z", dateTo="2026-12-21T00:00:00.000Z", resamplePeriod=10, resampleType="avg", rowLimit=100000))]:
        t0 = time.time(); r, nbytes = get("scalardata/" + label.split()[0].replace("loc", "location").replace("dev", "device"), **p)
        if "_error" in r: print("LIVE", label, r); continue
        pr = pairs(r); top = sorted((t, v) for t, v in pr.items() if 5.5 <= v[0] < 8 and v[1] is not None)
        print("LIVE", label, "| seconds", round(time.time() - t0, 1), "| bytes", nbytes, "| sensors", [s["propertyCode"] for s in r.get("sensorData") or []],
              "| rows", len(pr), "| top rows", len(top), "| last top", top[-1] if top else None, "| median top temp", med([v[1] for _, v in top]), "| next", bool(r.get("next")), "| msgs", r.get("messages"))
    sys.exit()
dev, a, b = sys.argv[1], dt.date.fromisoformat(sys.argv[2]), dt.date.fromisoformat(sys.argv[3])
print("COLS,date,device,n_top,t_top,s_top,min_depth,t_10_20,t_100plus,seconds", flush=True)
d = a
while d < b:
    t0 = time.time()
    r, _ = get("scalardata/device", deviceCode=dev, dateFrom=iso(dt.datetime.combine(d, dt.time(0))), dateTo=iso(dt.datetime.combine(d + dt.timedelta(days=1), dt.time(0))), resamplePeriod=10, resampleType="avg", rowLimit=100000)
    if "_error" in r: print(f"ROW,{d},{dev},ERR {r.get('_error')}", flush=True); d += dt.timedelta(days=1); continue
    pr = pairs(r)
    if not pr: print(f"ROW,{d},{dev},0", flush=True); d += dt.timedelta(days=1); continue
    top = [v for v in pr.values() if 5.5 <= v[0] < 8]
    print(f"ROW,{d},{dev},{len(top)},{med([v[1] for v in top if v[1] is not None])},{med([v[2] for v in top if v[2] is not None])},{round(min(v[0] for v in pr.values()), 2)},"
          f"{med([v[1] for v in pr.values() if 10 <= v[0] < 20 and v[1] is not None])},{med([v[1] for v in pr.values() if v[0] >= 100 and v[1] is not None])},{round(time.time() - t0, 1)}", flush=True)
    d += dt.timedelta(days=1)
