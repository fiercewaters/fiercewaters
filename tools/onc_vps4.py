"""Patricia Bay profiler uptime: days per month with CTD data since 2023, and with FLNTU (chlorophyll) data since 2021.
Uses hourly averages by device. Prints no token."""
import json, os, re, urllib.parse, urllib.request, urllib.error, datetime as dt, collections
T = os.environ["ONC_TOKEN"].strip(); B = "https://data.oceannetworks.ca/api/"
def get(path, **p):
    url = B + path + "?" + urllib.parse.urlencode({**p, "token": T})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "glow-forecast research"}), timeout=300) as r:
            return json.loads(re.sub(rb'-?\b(NaN|nan|Infinity)\b', b'null', r.read()))
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "_body": e.read().decode("utf-8", "replace")[:200].replace(T, "***")}
    except Exception as e:
        return {"_error": str(e)[:200]}
iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%S.000Z")
U = dt.timezone.utc
def uptime(label, devs, prop):
    days = collections.defaultdict(set); hrs = collections.Counter(); first = []
    for dev, a, b in devs:
        d = a
        while d < b:
            e = min(b, d + dt.timedelta(days=30))
            r = get("scalardata/device", deviceCode=dev, dateFrom=iso(d), dateTo=iso(e), resamplePeriod=3600, resampleType="avg", rowLimit=100000)
            if "_error" in r: print("ERR", label, dev, d.date(), r); d = e; continue
            for s in [x for x in r.get("sensorData") or [] if x.get("propertyCode") == prop or (first.append(x.get("propertyCode")) and False)]:
                dd = s.get("data") or {}
                for t, v in zip(dd.get("sampleTimes") or [], dd.get("values") or []):
                    if v is not None: days[t[:7]].add(t[:10]); hrs[t[:7]] += 1
            d = e
    print(f"\n=== {label}: days with data per month | other properties seen:", sorted(set(map(str, first)))[:20])
    for m in sorted(days): print("UP", label, m, "days", len(days[m]), "hours", hrs[m])
now = dt.datetime.now(U)
D = lambda s: dt.datetime.fromisoformat(s).replace(tzinfo=U)
uptime("CTD", [("SBECTD19p6938", D("2023-10-27T19:11"), D("2024-02-21T19:55")), ("SBECTD19p7792", D("2024-04-12T18:10"), D("2025-08-06T16:01")),
               ("SBECTD19p6936", D("2025-08-06T21:54"), D("2026-09-02T19:01")), ("SBECTD19p7792", D("2026-09-02T20:00"), now)], "seawatertemperature")
uptime("FLNTU", [("WLFLNTU060901", D("2021-05-28T23:00"), D("2022-12-24T02:12")), ("WETLABSECOFLNTUS4670", D("2023-10-27T16:35"), D("2024-02-21T19:55")),
                 ("WETLABSECOFLNTUS4670", D("2024-04-12T18:10"), D("2025-08-06T16:01")), ("WETLABSFLNTUS3441", D("2025-08-06T21:54"), D("2026-09-02T19:01"))], "chlorophyll")
