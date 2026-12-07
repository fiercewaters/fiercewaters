"""Research pull for Brentwood Bay (Saanich Inlet). Runs in GitHub Actions on the research branch only.

1. Lists SalishSeaCast datasets and their time ranges, and saves the metadata of the ones we care about.
2. Pulls the surface (depth index 0) history at the inlet cell gridY 337, gridX 202 from 2007 to now:
   temperature and salinity (physics), diatoms, flagellates and nitrate (biology). Daily datasets are used
   when the server has them, otherwise hourly ones. One request per dataset per year, written to out/ssc/.
3. Checks the rolling surface forecast dataset ubcSSfSurfaceTracerFields1h (what it holds, how far ahead).
4. Tests CORS: sends each candidate live-data URL a GET (and an OPTIONS preflight) with Origin https://oceanglow.net
   and records whether the browser would be allowed to read the answer.
Everything goes to out/. Standard library only."""
import csv, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

ERD = "https://salishsea.eos.ubc.ca/erddap"
Y, X = 337, 202
OUT = "out"
UA = {"User-Agent": "glow-forecast research (oceanglow.net)"}
os.makedirs(f"{OUT}/ssc", exist_ok=True)
NOW = datetime.now(timezone.utc)


def log(*a):
    print(*a, flush=True)


def get(url, timeout=600, tries=4, headers=None, method="GET"):
    last = None
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={**UA, **(headers or {})}, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            body = e.read()
            if e.code in (400, 404):
                return e.code, dict(e.headers), body
            last = f"HTTP {e.code} {body[:300]!r}"
        except Exception as e:  # noqa: BLE001
            last = repr(e)
        log("  retry", k + 1, url[:160], last)
        time.sleep(10 * (k + 1))
    return None, {}, (last or "").encode()


# ---------- 1. dataset list ----------
st, _, body = get(f"{ERD}/tabledap/allDatasets.csv?datasetID,title,dataStructure,minTime,maxTime")
open(f"{OUT}/ssc_all_datasets.csv", "wb").write(body)
log("allDatasets", st, len(body), body[:200] if st != 200 else "")
rows = list(csv.DictReader(io.StringIO(body.decode("utf-8", "replace"))))[1:] if st == 200 else []
ids = {r["datasetID"]: r for r in rows}
for r in rows:
    if r["datasetID"].startswith("ubcSS"):
        log("DATASET", r["datasetID"], r.get("minTime"), r.get("maxTime"), "|", r.get("title", "")[:90])


def info(did):
    s, _, b = get(f"{ERD}/info/{did}/index.csv")
    if s != 200:
        return None
    open(f"{OUT}/ssc/info_{did}.csv", "wb").write(b)
    rr = list(csv.reader(io.StringIO(b.decode("utf-8", "replace"))))
    dims, vars_, attrs = [], [], {}
    for r in rr[1:]:
        if len(r) < 5:
            continue
        typ, var, name, dtype, val = r[:5]
        if typ == "dimension":
            dims.append(var)
        elif typ == "variable":
            vars_.append(var)
        elif typ == "attribute":
            attrs[(var, name)] = val
    return {"dims": dims, "vars": vars_, "attrs": attrs}


def pick(patterns):
    for p in patterns:
        hit = sorted(d for d in ids if re.fullmatch(p, d))
        if hit:
            return hit[-1]
    return None


phys = pick([r"ubcSSg3DPhysicsFields1dV21-11", r"ubcSSg3DPhysicsFields1hV21-11", r"ubcSSg3DTracerFields1dV21-11", r"ubcSSg3DTracerFields1hV21-11"])
bio = pick([r"ubcSSg3DBiologyFields1dV21-11", r"ubcSSg3DBiologyFields1hV21-11"])
fcst = [d for d in ids if d.startswith("ubcSSf")]
log("USING physics", phys, "biology", bio, "forecast-type datasets", fcst)
summary = {"run_utc": NOW.isoformat(), "physics": phys, "biology": bio, "forecast_datasets": fcst, "datasets": {}}
for d in [phys, bio, *fcst, "ubcSSg3DPhysicsFields1hV21-11", "ubcSSg3DBiologyFields1hV21-11"]:
    if d and d in ids and d not in summary["datasets"]:
        inf = info(d)
        summary["datasets"][d] = {"minTime": ids[d].get("minTime"), "maxTime": ids[d].get("maxTime"),
                                  "dims": inf and inf["dims"], "vars": inf and inf["vars"]}
        if inf:
            for (v, n), val in inf["attrs"].items():
                if n in ("units", "long_name") and v in ("temperature", "salinity", "diatoms", "flagellates", "nitrate", "sossheig", "votemper", "vosaline"):
                    summary["datasets"][d].setdefault("attrs", {})[f"{v}.{n}"] = val
            for (v, n), val in inf["attrs"].items():
                if v == "depth" and n == "actual_range":
                    summary["datasets"][d]["depth_range"] = val


def query(did, varnames, t0, t1, depth_idx=0):
    dims = summary["datasets"][did]["dims"]
    parts = []
    for dname in dims:
        if dname == "time":
            parts.append(f"[({t0}):1:({t1})]")
        elif dname == "depth":
            parts.append(f"[{depth_idx}:1:{depth_idx}]")
        elif dname == "gridY":
            parts.append(f"[{Y}:1:{Y}]")
        elif dname == "gridX":
            parts.append(f"[{X}:1:{X}]")
        else:
            parts.append("[0:1:0]")
    sub = "".join(parts)
    q = ",".join(f"{v}{sub}" for v in varnames)
    return f"{ERD}/griddap/{did}.csv?{urllib.parse.quote(q, safe='[]():,')}"


# ---------- 2. history ----------
def pull_history(did, want, tag):
    if not did:
        return
    have = [v for v in want if v in summary["datasets"][did]["vars"]]
    summary["datasets"][did]["pulled"] = have
    end = ids[did].get("maxTime") or NOW.isoformat()
    y1 = int(end[:4])
    for yr in range(2007, y1 + 1):
        fn = f"{OUT}/ssc/{tag}_{yr}.csv"
        if os.path.exists(fn):
            continue
        t0 = f"{yr}-01-01T00:00:00Z"
        t1 = f"{yr}-12-31T23:59:59Z" if yr < y1 else end
        t_start = time.time()
        s, _, b = get(query(did, have, t0, t1), timeout=900)
        log(f"  {tag} {yr}: HTTP {s}, {len(b)} bytes, {time.time() - t_start:.0f}s")
        if s == 200:
            open(fn, "wb").write(b)
        else:
            open(fn + ".err", "wb").write(b[:2000])


if not os.environ.get("SKIP_HISTORY"):
    pull_history(phys, ["temperature", "salinity"], "phys")
    pull_history(bio, ["diatoms", "flagellates", "nitrate"], "bio")
else:
    for d in (phys, bio):
        if d:
            s_, _, b_ = get(query(d, [v for v in ("temperature", "salinity", "diatoms", "flagellates") if v in summary["datasets"][d]["vars"]], "2026-11-20T00:00:00Z", ids[d]["maxTime"]), timeout=300)
            log("RECENT", d, s_); open(f"{OUT}/ssc/recent_{d}.csv", "wb").write(b_)

# ---------- 3. rolling forecast ----------
for d in fcst:
    meta = summary["datasets"].get(d) or {}
    vs = [v for v in (meta.get("vars") or []) if v not in ("time", "depth", "gridY", "gridX", "latitude", "longitude")]
    mt = ids[d].get("maxTime")
    if not vs or not mt:
        continue
    t1 = datetime.fromisoformat(mt.replace("Z", "+00:00"))
    t0 = datetime.fromtimestamp(t1.timestamp() - 6 * 86400, timezone.utc)
    s, _, b = get(query(d, vs[:6], t0.strftime("%Y-%m-%dT%H:%M:%SZ"), mt), timeout=600)
    log("FORECAST", d, "HTTP", s, len(b), "bytes")
    open(f"{OUT}/ssc/fcst_{d}.csv" + ("" if s == 200 else ".err"), "wb").write(b)

# ---------- 4. CORS ----------
ORIGIN = "https://oceanglow.net"
tests = [
    ("SalishSeaCast ERDDAP, physics latest", f"{ERD}/griddap/ubcSSg3DPhysicsFields1hV21-11.csv?temperature[(last)][0][{Y}][{X}]"),
    ("SalishSeaCast ERDDAP, biology latest", f"{ERD}/griddap/ubcSSg3DBiologyFields1hV21-11.csv?diatoms[(last)][0][{Y}][{X}]"),
    ("SalishSeaCast ERDDAP, surface forecast latest", f"{ERD}/griddap/ubcSSfSurfaceTracerFields1h.csv?time[(last)]"),
    ("CIOOS Pacific ERDDAP", "https://erddap.cioos.ca/erddap/info/BCSOP_daily/index.json"),
    ("CoastWatch West Coast ERDDAP", "https://coastwatch.pfeg.noaa.gov/erddap/info/index.json?page=1&itemsPerPage=1"),
    ("NOAA CoastWatch ERDDAP", "https://coastwatch.noaa.gov/erddap/info/index.json?page=1&itemsPerPage=1"),
    ("CHS tides (IWLS) Patricia Bay", "https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/5cebf1df3d0f4a073c4bbd2d/data?time-series-code=wlp-hilo&from=2026-12-07T00:00:00Z&to=2026-12-08T00:00:00Z"),
    ("ECCC weather API, hourly climate", "https://api.weather.gc.ca/collections/climate-hourly/items?CLIMATE_IDENTIFIER=1018621&sortby=-LOCAL_DATE&limit=2&f=json"),
    ("ECCC weather API, SWOB realtime", "https://api.weather.gc.ca/collections/swob-realtime/items?limit=1&f=json"),
    ("ECCC GeoMet WMS", "https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetCapabilities&layer=CIOPS-SalishSea_500m_SeaWaterPotentialTemp_0.5m"),
    ("ECCC Datamart (CIOPS files)", "https://dd.weather.gc.ca/"),
    ("Open-Meteo forecast", "https://api.open-meteo.com/v1/forecast?latitude=48.574&longitude=-123.465&hourly=cloud_cover&forecast_days=1"),
    ("Open-Meteo archive", "https://archive-api.open-meteo.com/v1/archive?latitude=48.574&longitude=-123.465&start_date=2026-11-01&end_date=2026-11-02&daily=precipitation_sum"),
    ("Open-Meteo marine", "https://marine-api.open-meteo.com/v1/marine?latitude=48.574&longitude=-123.465&hourly=sea_surface_temperature&forecast_days=1"),
    ("MET Norway forecast", "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=48.574&lon=-123.465"),
    ("ONC Oceans 3.0 (no token)", "https://data.oceannetworks.ca/api/locations?locationCode=TWSB"),
    ("NOAA CO-OPS tides", "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?date=latest&station=9444900&product=water_temperature&units=metric&time_zone=gmt&format=json&application=glow_research"),
    ("NOAA SSCOFS on AWS", "https://noaa-nos-ofs-pds.s3.amazonaws.com/?list-type=2&prefix=sscofs/netcdf/2026/12/&max-keys=1"),
    ("NDBC realtime text", "https://www.ndbc.noaa.gov/data/realtime2/46088.txt"),
    ("UW LiveOcean output", "https://liveocean.apl.uw.edu/output/"),
    ("UVic school weather station", "https://weather.uvic.ca/station.php?id=109"),
]
cors = []
for name, url in ([] if os.environ.get("SKIP_HISTORY") else tests):
    s, h, b = get(url, timeout=90, tries=2, headers={"Origin": ORIGIN})
    hl = {k.lower(): v for k, v in h.items()}
    ps, ph, _ = get(url, timeout=60, tries=1, method="OPTIONS",
                    headers={"Origin": ORIGIN, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "content-type"})
    phl = {k.lower(): v for k, v in ph.items()}
    acao = hl.get("access-control-allow-origin")
    ok = s == 200 and acao in ("*", ORIGIN)
    rec = {"name": name, "url": url, "status": s, "acao": acao, "browser_can_read": ok,
           "content_type": hl.get("content-type"), "bytes": len(b),
           "preflight_status": ps, "preflight_acao": phl.get("access-control-allow-origin"),
           "preflight_methods": phl.get("access-control-allow-methods"), "snippet": b[:160].decode("utf-8", "replace") if s != 200 else ""}
    cors.append(rec)
    log("CORS", "OK " if ok else "NO ", s, acao, "|", name)
json.dump(cors, open(f"{OUT}/cors.json", "w"), indent=1)

summary["finished_utc"] = datetime.now(timezone.utc).isoformat()
json.dump(summary, open(f"{OUT}/ssc_summary.json", "w"), indent=1)
log("DONE")
