"""Probe ONC scalardata options for the hourly job. Prints no token."""
import json, os, urllib.parse, urllib.request, urllib.error
T = os.environ["ONC_TOKEN"].strip()
def get(path, **p):
    url = "https://data.oceannetworks.ca/api/" + path + "?" + urllib.parse.urlencode({**p, "token": T})
    try:
        with urllib.request.urlopen(url, timeout=90) as r:
            raw = r.read(); return len(raw), json.loads(raw)
    except urllib.error.HTTPError as e:
        return 0, {"_error": e.code, "_body": e.read().decode()[:400].replace(T, "***")}
for loc, cat in [("YPVPF", "WINDMONITOR"), ("TWSB", "TURBCHLFL"), ("TWSB", "TSG")]:
    for extra in [dict(resamplePeriod=3600, resampleType="avg"), dict(resamplePeriod=3600, resampleType="avg", propertyCode="windspeed" if cat=="WINDMONITOR" else "chlorophyll" if cat=="TURBCHLFL" else "seawatertemperature")]:
        n, r = get("scalardata/location", locationCode=loc, deviceCategoryCode=cat, dateFrom="-P1D", rowLimit=100, **extra)
        print(f"\n{loc} {cat} {extra} -> {n} bytes")
        if "_error" in r: print("  ERROR", r); continue
        print("  keys:", list(r.keys()), "next:", bool(r.get("next")))
        for s in r.get("sensorData") or []:
            d = s.get("data") or {}
            ts, vs = d.get("sampleTimes") or [], d.get("values") or []
            print(f"  {s.get('propertyCode')} | {s.get('sensorName')} | {s.get('unitOfMeasure')} | n={len(vs)} | first {ts[:1]} {vs[:1]} | last {ts[-1:]} {vs[-3:]} | keys {list(d.keys())}")
