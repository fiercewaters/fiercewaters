"""Patricia Bay VPS (profiler) check: deployments, devices, recent scalar data and archive files for
temperature (CTD) and chlorophyll (fluorometer) at YPVPP / YPVPF and nearby codes. Prints no token."""
import json, os, sys, urllib.parse, urllib.request, urllib.error, re, datetime as dt, collections
T = os.environ["ONC_TOKEN"].strip(); B = "https://data.oceannetworks.ca/api/"
def get(path, **p):
    url = B + path + "?" + urllib.parse.urlencode({**p, "token": T})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "glow-forecast research"}), timeout=180) as r:
            return json.loads(re.sub(rb'-?\b(NaN|nan|Infinity)\b', b'null', r.read()))
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "_body": e.read().decode("utf-8", "replace")[:200].replace(T, "***")}
    except Exception as e:
        return {"_error": str(e)[:200]}
now = dt.datetime.now(dt.timezone.utc)
iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%S.000Z")
codes = ["YPVP", "YPVPP", "YPVPF", "YPVPP.C1", "YPVPP.C2", "YPVPP.F1", "YPVPP.F2", "YPVPP.O1", "YPVPP.O2", "YPVPF.J1", "YPVPF.J2", "CFMTC", "PBY"]
for c in codes:
    L = get("locations", locationCode=c)
    if isinstance(L, list) and L:
        x = L[0]; print("LOC", c, "|", x.get("locationName"), "|", x.get("lat"), x.get("lon"), "depth", x.get("depth"), "| hasDeviceData", x.get("hasDeviceData"))
    else:
        print("LOC", c, L)
print("\n=== deployments (last 6 per code)")
devs = set()
for c in codes:
    D = get("deployments", locationCode=c)
    if not isinstance(D, list): print("DEP", c, D); continue
    D.sort(key=lambda d: d.get("begin") or "")
    for d in D[-6:]:
        print("DEP", c, d.get("deviceCategoryCode"), d.get("deviceCode"), "| begin", d.get("begin"), "| end", d.get("end"), "| depth", d.get("depth"))
        if (d.get("end") is None or d.get("end") > "2026-06") and d.get("deviceCode"): devs.add((c, d.get("deviceCode"), d.get("deviceCategoryCode")))
print("\n=== recent CTD / fluorometer deployments anywhere within ~15 km")
for cat in ("CTD", "FLUOROMETER", "FLNTU", "TEMPSENSOR", "TEMPHUMID", "METSTN"):
    D = get("deployments", deviceCategoryCode=cat, dateFrom="2026-09-01T00:00:00.000Z")
    if not isinstance(D, list): print("CATDEP", cat, D); continue
    for d in D:
        lat, lon = d.get("lat"), d.get("lon")
        if lat and lon and 48.45 < lat < 48.75 and -123.65 < lon < -123.35:
            print("CATDEP", cat, d.get("locationCode"), d.get("deviceCode"), "| begin", d.get("begin"), "| end", d.get("end"), "| depth", d.get("depth"), "|", lat, lon)
            devs.add((d.get("locationCode"), d.get("deviceCode"), cat))
print("\n=== scalar data, last 7 days, by location and category")
for c in ("YPVPP", "YPVPF", "YPVP"):
    for cat in ("CTD", "FLUOROMETER", "FLNTU", "TEMPSENSOR", "TEMPHUMID", "METSTN", "OXYSENSOR", None):
        p = dict(locationCode=c, dateFrom=iso(now - dt.timedelta(days=7)), dateTo=iso(now), resamplePeriod=3600, resampleType="avg", rowLimit=500)
        if cat: p["deviceCategoryCode"] = cat
        r = get("scalardata/location", **p)
        if "_error" in r: print("SD", c, cat, r["_error"], r.get("_body", "")[:120]); continue
        for s in r.get("sensorData") or []:
            v = [x for x in (s.get("data") or {}).get("values") or [] if x is not None]; t = (s.get("data") or {}).get("sampleTimes") or []
            print("SD", c, cat, "|", s.get("propertyCode"), "|", s.get("sensorName"), "|", s.get("unitOfMeasure"), "| n", len(v), "| last", t[-1] if t else None, "| min/max", (min(v), max(v)) if v else None)
print("\n=== scalar data by device, last 7 days")
for c, dc, cat in sorted(devs):
    r = get("scalardata/device", deviceCode=dc, dateFrom=iso(now - dt.timedelta(days=7)), dateTo=iso(now), resamplePeriod=3600, resampleType="avg", rowLimit=500)
    if "_error" in r: print("SDD", c, dc, cat, r["_error"], r.get("_body", "")[:120]); continue
    for s in r.get("sensorData") or []:
        v = [x for x in (s.get("data") or {}).get("values") or [] if x is not None]; t = (s.get("data") or {}).get("sampleTimes") or []
        print("SDD", c, dc, cat, "|", s.get("propertyCode"), "|", s.get("sensorName"), "| n", len(v), "| last", t[-1] if t else None, "| min/max", (round(min(v), 3), round(max(v), 3)) if v else None)
print("\n=== archive files, last 10 days")
for c in ("YPVPP", "YPVP", "YPVPF"):
    for cat in ("CTD", "FLUOROMETER", "FLNTU", None):
        p = dict(locationCode=c, dateFrom=iso(now - dt.timedelta(days=10)), dateTo=iso(now), returnOptions="all", rowLimit=50)
        if cat: p["deviceCategoryCode"] = cat
        r = get("archivefiles/location", **p)
        if isinstance(r, dict) and "_error" in r: print("AF", c, cat, r["_error"], r.get("_body", "")[:120]); continue
        fs = r.get("files") if isinstance(r, dict) else r
        print("AF", c, cat, "files", len(fs or []))
        for f in (fs or [])[:8]:
            print("   ", f if isinstance(f, str) else {k: f.get(k) for k in ("filename", "dateFrom", "dateTo", "fileSize", "deviceCode")})
