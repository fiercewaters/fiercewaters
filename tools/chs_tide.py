"""One-off: fetch Canadian Hydrographic Service tide predictions for stations near Brentwood Bay.
Prints station matches, then hourly predictions (wlp) for Patricia Bay over a year, and high/low
predictions for a check window. Output goes to the Actions log."""
import json, urllib.request, urllib.parse, datetime as dt, time, sys
API = "https://api-iwls.dfo-mpo.gc.ca/api/v1"
def get(path, **q):
    url = f"{API}/{path}" + ("?" + urllib.parse.urlencode(q) if q else "")
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "glow-forecast"}), timeout=60) as r:
                return json.load(r)
        except Exception as e:
            print("retry", url, e, file=sys.stderr); time.sleep(3 * (k + 1))
    raise SystemExit("failed " + url)
st = get("stations", **{"chs-region-code": "PAC"})
keys = ("Patricia", "Brentwood", "Saanich", "Finlayson", "Tod Inlet", "Bamberton", "Fulford", "Sidney", "Victoria")
pick = {}
for s in st:
    if any(k in s["officialName"] for k in keys):
        ts = [t["code"] for t in s.get("timeSeries", [])]
        print("STATION", s["code"], s["id"], s["officialName"], s.get("latitude"), s.get("longitude"), ts)
        pick[s["code"]] = s
pb = pick.get("07277") or next(s for s in st if "Patricia" in s["officialName"])
print("USING", pb["code"], pb["officialName"])
def series(sid, code, a, b, step):
    out = []
    t = a
    while t < b:
        u = min(b, t + step)
        d = get(f"stations/{sid}/data", **{"time-series-code": code, "from": t.strftime("%Y-%m-%dT%H:%M:%SZ"), "to": u.strftime("%Y-%m-%dT%H:%M:%SZ")})
        out += [(x["eventDate"], x["value"]) for x in d]
        t = u; time.sleep(0.3)
    return out
a = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc); b = dt.datetime(2027, 1, 1, tzinfo=dt.timezone.utc)
w = series(pb["id"], "wlp", a, b, dt.timedelta(days=7))
hourly = [(t, v) for t, v in w if t[14:16] == "00"]
print("WLP_COUNT", len(w), len(hourly))
for i in range(0, len(hourly), 24):
    chunk = hourly[i:i + 24]
    print("WLP", chunk[0][0][:13], ",".join(f"{v:.3f}" for _, v in chunk))
hl = series(pb["id"], "wlp-hilo", dt.datetime(2026, 11, 25, tzinfo=dt.timezone.utc), dt.datetime(2027, 9, 30, tzinfo=dt.timezone.utc), dt.timedelta(days=30))
for t, v in hl:
    print("HILO", t, f"{v:.2f}")
