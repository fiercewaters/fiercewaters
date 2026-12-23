"""Brentwood Bay public glow evidence: iNaturalist observations near Saanich Inlet (Noctiluca, dinoflagellates,
glow mentions) and the GetYourGuide review list for the Brentwood Bay bioluminescence tour (activity 595738).
Prints tab-separated rows to the log. Reviewer names are not kept."""
import json, time, urllib.parse, urllib.request, urllib.error
UA = "glow-forecast research (low volume)"
def get(url, headers=None):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")[:400]
    except Exception as e:
        return None, str(e)[:300]
clean = lambda s: " ".join(str(s or "").split())[:400]
# --- iNaturalist ---
INAT = "https://api.inaturalist.org/v1/observations?"
seen = set()
queries = [
    ("noctiluca_40km", dict(taxon_name="Noctiluca scintillans", lat=48.58, lng=-123.47, radius=40)),
    ("dinoflagellates_25km", dict(taxon_name="Dinophyceae", lat=48.58, lng=-123.47, radius=25)),
    ("text_bioluminescen_25km", dict(q="bioluminescen", search_on="description", lat=48.58, lng=-123.47, radius=25)),
    ("text_biolum_tags_25km", dict(q="bioluminescence", search_on="tags", lat=48.58, lng=-123.47, radius=25)),
    ("text_phosphoresc_25km", dict(q="phosphorescen", search_on="description", lat=48.58, lng=-123.47, radius=25)),
    ("text_glow_15km", dict(q="glow", search_on="description", lat=48.58, lng=-123.47, radius=15)),
]
for label, p in queries:
    page, total = 1, None
    while True:
        st, body = get(INAT + urllib.parse.urlencode({**p, "per_page": 200, "page": page, "order_by": "observed_on", "order": "desc"}))
        if st != 200: print("INATERR", label, st, clean(body)); break
        j = json.loads(body); total = j.get("total_results"); res = j.get("results") or []
        for o in res:
            t = o.get("taxon") or {}
            print("INAT", label, o.get("id"), o.get("observed_on"), o.get("time_observed_at"), clean(o.get("place_guess")),
                  (o.get("location") or ""), t.get("name"), o.get("quality_grade"), "DESC:", clean(o.get("description")), sep="\t")
        if page * 200 >= (total or 0) or not res or page >= 5: break
        page += 1; time.sleep(1.5)
    print("INATTOTAL", label, total)
    time.sleep(1.5)
# --- GetYourGuide ---
base = "https://travelers-api.getyourguide.com/activities/595738/reviews"
hdrs = {"Accept-Language": "en-US", "Accept-Currency": "CAD", "Origin": "https://www.getyourguide.com", "Referer": "https://www.getyourguide.com/"}
got = 0
for off in range(0, 400, 50):
    st, body = get(base + "?" + urllib.parse.urlencode({"limit": 50, "offset": off, "sortBy": "date_desc"}), hdrs)
    if st != 200: print("GYGERR", off, st, clean(body)); break
    j = json.loads(body)
    revs = j.get("reviews") or j.get("data") or []
    if off == 0: print("GYGKEYS", list(j.keys())[:20], "| total", j.get("totalCount") or j.get("total") or j.get("totalReviews"))
    for r in revs:
        d = {k: r.get(k) for k in ("created", "date", "travelDate", "rating", "language", "title", "message", "comment", "text", "isTranslated")}
        if off == 0 and got == 0: print("GYGREVKEYS", sorted(r.keys()))
        print("GYG", d.get("created") or d.get("date"), d.get("travelDate"), d.get("rating"), d.get("language"),
              clean(d.get("title")), "TEXT:", clean(d.get("message") or d.get("comment") or d.get("text")), sep="\t")
        got += 1
    if len(revs) < 50: break
    time.sleep(1.5)
print("GYGCOUNT", got)
