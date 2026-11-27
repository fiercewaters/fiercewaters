"""Daily-average history of Swartz Bay ferry water temperature and salinity, printed as CSV lines. Prints no token."""
import json, os, re, urllib.parse, urllib.request, urllib.error, datetime as dt
T = os.environ["ONC_TOKEN"].strip()
def get(**p):
    url = "https://data.oceannetworks.ca/api/scalardata/location?" + urllib.parse.urlencode({**p, "token": T})
    try:
        with urllib.request.urlopen(url, timeout=180) as r:
            return json.loads(re.sub(rb'-?\b(NaN|nan|Infinity)\b', b'null', r.read()))
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "_body": e.read().decode()[:300].replace(T, "***")}
for prop in ("seawatertemperature", "salinity"):
    for y in range(2012, 2027):
        r = get(locationCode="TWSB", deviceCategoryCode="TSG", propertyCode=prop, dateFrom=f"{y}-01-01T00:00:00.000Z",
                dateTo=f"{y+1}-01-01T00:00:00.000Z", resamplePeriod=86400, resampleType="avg", rowLimit=400)
        if "_error" in r: print(f"#ERR {prop} {y} {r}"); continue
        n = 0
        for s in r.get("sensorData") or []:
            d = s.get("data") or {}
            for t, v in zip(d.get("sampleTimes") or [], d.get("values") or []):
                if v is not None: print(f"ROW,{prop},{t[:10]},{v:.3f}"); n += 1
        print(f"#YEAR {prop} {y} {n}")
