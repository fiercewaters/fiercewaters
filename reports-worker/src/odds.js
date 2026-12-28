// Keeps the odds the forecast published for each night, so visitor reports can be compared with them later.
// Reads oceanglow.net/forecast/odds.json (written several times a day by .github/workflows/odds.yml).
// shown: the odds on the page. model: the odds from season, darkness and conditions alone, before any visitor
// report counted, which is the fair one to check reports against. The last update before midnight stays.

const URL_ODDS = 'https://oceanglow.net/forecast/odds.json';
const ok = (v) => typeof v === 'number' && v >= 0 && v <= 1;

export async function refreshOdds(env, sites, get = fetch) {
  try {
    const r = await get(`${URL_ODDS}?h=${Math.floor(Date.now() / 36e5)}`);
    if (!r.ok) return { error: r.status };
    const j = await r.json(), at = Date.parse(j.generated);
    if (!(at > 0)) return { error: 'no time' };
    const rows = Object.entries(j.sites || {}).filter(([id, o]) => Object.hasOwn(sites, id) && o && ok(o.p) && ok(o.c)
      && /^\d{4}-\d{2}-\d{2}$/.test(o.d) && Math.abs(Date.parse(o.d) - at) < 2 * 864e5);
    if (!rows.length) return { rows: 0 };
    await env.DB.batch(rows.map(([id, o]) => env.DB.prepare(
      `INSERT INTO odds (site, night, shown, model, at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (site, night) DO UPDATE SET shown = excluded.shown, model = excluded.model, at = excluded.at WHERE excluded.at > odds.at`
    ).bind(id, o.d, o.p, o.c, at)));
    return { rows: rows.length };
  } catch (err) {
    return { error: String((err && err.message) || err) };
  }
}
