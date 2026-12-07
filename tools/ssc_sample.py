"""Sample SalishSeaCast at the Brentwood Bay cell (gridY 337, gridX 202): all 24 hours of every 5th day
plus every day with an inlet cast, for the years given. Physics depth 0.5-4.5 m, biology at 0.5 m.
Each day is one model file on the server (about 10 s), so requests go one at a time.
usage: python ssc_sample.py YEAR_FROM YEAR_TO OUT.csv"""
import sys, time, urllib.request, urllib.error, datetime as dt
E = "https://salishsea.eos.ubc.ca/erddap/griddap/"
y0, y1, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
cast = set(open("tools/brentwood_cast_days.txt").read().split())
days = []
d = dt.date(y0, 1, 1)
while d <= min(dt.date(y1, 12, 31), dt.date.today() - dt.timedelta(days=1)):
    if d.timetuple().tm_yday % 5 == 0 or d.isoformat() in cast:
        days.append(d)
    d += dt.timedelta(days=1)
print(len(days), "days", flush=True)
f = open(out, "w")
f.write("kind,time,depth,temperature,salinity,diatoms,flagellates,nitrate\n")
def get(url):
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "glow-forecast research"}), timeout=180) as r:
                return r.read().decode()
        except Exception as e:
            print("retry", k, url[-90:], repr(e)[:120], flush=True); time.sleep(20)
    return None
t_start = time.time()
for i, d in enumerate(days):
    a, b = f"{d}T00:30:00Z", f"{d}T23:30:00Z"
    p = get(E + f"ubcSSg3DPhysicsFields1hV21-11.csv?temperature[({a}):1:({b})][0:1:4][337][202],salinity[({a}):1:({b})][0:1:4][337][202]")
    if p:
        for ln in p.splitlines()[2:]:
            t, dep, _, _, T, S = ln.split(",")
            f.write(f"phys,{t},{dep},{T},{S},,,\n")
    q = get(E + f"ubcSSg3DBiologyFields1hV21-11.csv?diatoms[({a}):1:({b})][0][337][202],flagellates[({a}):1:({b})][0][337][202],nitrate[({a}):1:({b})][0][337][202]")
    if q:
        for ln in q.splitlines()[2:]:
            t, dep, _, _, D, F, N = ln.split(",")
            f.write(f"bio,{t},{dep},,,{D},{F},{N}\n")
    f.flush()
    if i % 20 == 0:
        print(i, d, f"{time.time() - t_start:.0f}s", flush=True)
print("DONE", f"{time.time() - t_start:.0f}s")
