"""Ferry (Swartz Bay route) water temperature, 2019 to now, from any sensor that measures it. Daily means as CSV. Prints no token."""
import json, os, re, urllib.parse, urllib.request, urllib.error, datetime as dt, collections
T = os.environ["ONC_TOKEN"].strip()
def get(**p):
    url = "https://data.oceannetworks.ca/api/scalardata/location?" + urllib.parse.urlencode({**p, "token": T})
    try:
        with urllib.request.urlopen(url, timeout=180) as r:
            return json.loads(re.sub(rb'-?\b(NaN|nan|Infinity)\b', b'null', r.read()))
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "_body": e.read().decode()[:160].replace(T, "***")}
months = []
d = dt.date(2019, 1, 1)
while d < dt.date(2026, 12, 1):
    n = dt.date(d.year + d.month // 12, d.month % 12 + 1, 1); months.append((d, n)); d = n
for cat in ("TSG", "OXYSENSOR", "TEMPSENSOR"):
    daily = collections.defaultdict(list); errs = 0
    for a, b in months:
        r = get(locationCode="TWSB", deviceCategoryCode=cat, dateFrom=f"{a}T00:00:00.000Z", dateTo=f"{min(b, dt.date(2026,11,27))}T00:00:00.000Z",
                resamplePeriod=3600, resampleType="avg", rowLimit=1000)
        if "_error" in r: errs += 1; continue
        for s in r.get("sensorData") or []:
            if s.get("propertyCode") not in ("seawatertemperature", "temperature") and "emperature" not in (s.get("sensorName") or ""): continue
            dd = s.get("data") or {}
            for t, v in zip(dd.get("sampleTimes") or [], dd.get("values") or []):
                if v is not None and -2 < v < 30: daily[t[:10]].append(v)
    print(f"#CAT {cat} days={len(daily)} months_with_error={errs}")
    for k in sorted(daily): print(f"ROW,{cat},{k},{sum(daily[k])/len(daily[k]):.3f},{len(daily[k])}")
