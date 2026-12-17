"""Summarise Open-Meteo hourly history for the Puerto Rico bays, to set the forecast's factor thresholds.

usage: pr_wx_summary.py om_<site>.json ...   (writes pr_daily.csv and prints summaries)
"""
import csv, json, sys
from collections import defaultdict

def pctl(a, q):
    a = sorted(x for x in a if x is not None)
    if not a:
        return float("nan")
    k = (len(a) - 1) * q
    i = int(k)
    return a[i] + (a[min(i + 1, len(a) - 1)] - a[i]) * (k - i)

daily_rows = []
for path in sys.argv[1:]:
    site = path[3:-5]
    h = json.load(open(path))["hourly"]
    t, U, D, R, C = h["time"], h["wind_speed_10m"], h["wind_direction_10m"], h["precipitation"], h["cloud_cover"]
    n = len(t)
    print(f"\n#### {site}: {n} hours {t[0]} to {t[-1]}")
    by_month = defaultdict(lambda: defaultdict(list))
    sec_all = defaultdict(lambda: [0.0] * 8)
    for i in range(n):
        if U[i] is not None and D[i] is not None:
            sec_all[int(t[i][5:7])][round((D[i] % 360) / 45) % 8] += U[i]
        if t[i][11:13] != "19" or i < 168:
            continue
        m = int(t[i][5:7])
        w72 = [u for u in U[i - 72:i] if u is not None]
        r72 = [r for r in R[i - 72:i] if r is not None]
        r168 = [r for r in R[i - 168:i] if r is not None]
        u4 = [u for u in U[i:i + 4] if u is not None]
        day = [C[j] for j in range(i - 13, i - 1) if C[j] is not None]  # 06-18 local
        rec = dict(u72=sum(w72) / len(w72) if w72 else None, r72=sum(r72) if r72 else None,
                   r168=sum(r168) if r168 else None, uv=sum(u4) / len(u4) if u4 else None,
                   sun=1 - sum(day) / len(day) / 100 if day else None)
        for k, v in rec.items():
            by_month[m][k].append(v)
        daily_rows.append(dict(site=site, date=t[i][:10], **{k: (round(v, 2) if v is not None else "") for k, v in rec.items()}))
    print("month | U72 p10 p25 p50 p75 p90 | R72 p50 p75 p90 p95 | R168 p50 p90 | Uview p50 p90 | sun p25 p50 p75 | top dir share")
    allm = defaultdict(list)
    for m in range(1, 13):
        b = by_month[m]
        for k in b:
            allm[k] += b[k]
        sec = sec_all[m]
        top = max(range(8), key=lambda j: sec[j])
        f = lambda k, q: pctl(b[k], q)
        print(f"{m:2d} | " + " ".join(f"{f('u72', q):4.1f}" for q in (.1, .25, .5, .75, .9)) + " | " +
              " ".join(f"{f('r72', q):5.1f}" for q in (.5, .75, .9, .95)) + " | " +
              " ".join(f"{f('r168', q):5.1f}" for q in (.5, .9)) + " | " +
              " ".join(f"{f('uv', q):4.1f}" for q in (.5, .9)) + " | " +
              " ".join(f"{f('sun', q):4.2f}" for q in (.25, .5, .75)) +
              f" | {['N','NE','E','SE','S','SW','W','NW'][top]} {sec[top] / (sum(sec) or 1):.2f}")
    print("all  U72", [round(pctl(allm['u72'], q), 2) for q in (.05, .1, .25, .5, .75, .9, .95)],
          "R72", [round(pctl(allm['r72'], q), 1) for q in (.5, .75, .9, .95, .99)],
          "R168", [round(pctl(allm['r168'], q), 1) for q in (.5, .75, .9, .95, .99)],
          "sun", [round(pctl(allm['sun'], q), 2) for q in (.1, .25, .5, .75, .9)])
    sec = [sum(sec_all[m][j] for m in sec_all) for j in range(8)]
    print("wind share by sector N..NW", [round(x / (sum(sec) or 1), 3) for x in sec])

with open("pr_daily.csv", "w", newline="") as fh:
    w = csv.DictWriter(fh, fieldnames=["site", "date", "u72", "r72", "r168", "uv", "sun"])
    w.writeheader()
    w.writerows(daily_rows)
print("\ndaily rows", len(daily_rows))
