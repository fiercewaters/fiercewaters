"""List Ocean Networks Canada locations near Saanich Inlet, what is deployed there now,
and the latest reading from each live sensor. Run by .github/workflows/onc-discover.yml.
Needs ONC_TOKEN in the environment. Prints no token."""
import json, os, sys, urllib.parse, urllib.request, urllib.error

TOKEN = os.environ.get("ONC_TOKEN", "").strip()
BASE = "https://data.oceannetworks.ca/api/"
if not TOKEN:
    print("ONC_TOKEN secret is missing."); sys.exit(1)

def get(path, **params):
    q = urllib.parse.urlencode({**params, "token": TOKEN})
    url = BASE + path + "?" + q
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "glow-forecast-discovery"}), timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:300].replace(TOKEN, "***")
        return {"_error": e.code, "_body": body}
    except Exception as e:
        return {"_error": str(e)[:200]}

LAT0, LON0 = 48.5745, -123.465
def km(lat, lon):
    import math
    return math.hypot((lat - LAT0) * 111.2, (lon - LON0) * 111.2 * math.cos(math.radians(LAT0)))

locs = get("locations")
if isinstance(locs, dict):
    print("locations call failed:", locs); sys.exit(1)
print(f"{len(locs)} locations in total")

near = []
for L in locs:
    lat, lon = L.get("lat"), L.get("lon")
    if lat is None or lon is None:
        continue
    d = km(lat, lon)
    if d <= 30:
        near.append((d, L))
near.sort(key=lambda x: x[0])
print(f"\n{len(near)} locations within 30 km of Brentwood Bay:")
for d, L in near:
    print(f"  {d:5.1f} km  {L.get('locationCode'):<14} {L.get('locationName')}  depth={L.get('depth')}  data={L.get('hasDeviceData')}")

print("\n=== Live deployments and latest readings (locations within 15 km, plus ferry routes) ===")
codes = [L["locationCode"] for d, L in near if d <= 15]
codes += [c for c in ("TWSB", "TWDP") if c not in codes]
for code in codes:
    deps = get("deployments", locationCode=code)
    if isinstance(deps, dict):
        print(f"\n{code}: deployments error {deps}"); continue
    live = [x for x in deps if not x.get("end") and not x.get("dateTo")]
    cats = sorted({x.get("deviceCategoryCode") for x in live if x.get("deviceCategoryCode")})
    print(f"\n{code}: {len(deps)} deployments, {len(live)} open; categories now: {', '.join(cats) or 'none'}")
    for x in live:
        print(f"    {x.get('deviceCategoryCode')}  {x.get('deviceCode')}  depth={x.get('depth')}  since={x.get('begin') or x.get('dateFrom')}")
    for cat in cats:
        r = get("scalardata/location", locationCode=code, deviceCategoryCode=cat, rowLimit=1, dateFrom="-PT6H")
        if isinstance(r, dict) and r.get("_error"):
            print(f"    [{cat}] latest: error {r.get('_error')} {r.get('_body','')[:150]}"); continue
        sensors = (r or {}).get("sensorData") or []
        if not sensors:
            print(f"    [{cat}] no scalar data in the last 6 hours"); continue
        for s in sensors[:12]:
            data = s.get("data") or {}
            t = (data.get("sampleTimes") or [None])[-1]
            v = (data.get("values") or [None])[-1]
            print(f"    [{cat}] {s.get('sensorName') or s.get('propertyCode')}: {v} {s.get('unitOfMeasure','')}  at {t}")
