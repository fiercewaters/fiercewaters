// Hourly fetch of live measurements from Ocean Networks Canada (Oceans 3.0 API).
// Needs the ONC_TOKEN secret. Stores hourly averages in the obs table.

export const SERIES = [
  // name      location  device category  property              what it is
  ['wind',    'YPVPF', 'WINDMONITOR', 'windspeed'],           // wind on the Saanich Inlet profiler float, about 6 km north of Brentwood Bay
  ['chl',     'TWSB',  'TURBCHLFL',   'chlorophyll'],         // Swartz Bay ferry, 3 m depth (regional, outside the inlet)
  ['ferry_t', 'TWSB',  'TSG',         'seawatertemperature'],
  ['ferry_s', 'TWSB',  'TSG',         'salinity'],
];
// Measurements are kept indefinitely as the historical record (about 35,000 small rows a year).

async function fetchSeries(env, [name, loc, cat, prop], since) {
  const q = new URLSearchParams({ locationCode: loc, deviceCategoryCode: cat, propertyCode: prop, dateFrom: since,
    resamplePeriod: '3600', resampleType: 'avg', rowLimit: '200', token: env.ONC_TOKEN });
  const res = await fetch('https://data.oceannetworks.ca/api/scalardata/location?' + q, { headers: { 'User-Agent': 'glow-forecast (oceanglow.net)' } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  // ONC writes missing values as bare NaN, which isn't valid JSON.
  const j = JSON.parse((await res.text()).replace(/-?\b(NaN|nan|Infinity)\b/g, 'null'));
  const s = (j.sensorData || []).find((x) => x.propertyCode === prop) || (j.sensorData || [])[0];
  const d = (s && s.data) || {}, ts = d.sampleTimes || [], vs = d.values || [];
  const rows = [];
  for (let i = 0; i < ts.length; i++) {
    const v = vs[i], t = Date.parse(ts[i]);
    if (typeof v === 'number' && isFinite(v) && isFinite(t)) rows.push([name, Math.floor(t / 36e5) * 36e5, v]);
  }
  return rows;
}

// Water temperature from the Saanich Inlet profiler (YPVPP, about 6 km north of Brentwood Bay). Its CTD climbs from
// about 196 m to about 5 to 6 m once to a few times a day and never reaches the surface, so we keep the 5.5 to 8 m
// band and store the median for each UTC hour as prof_t. Raw data is 4 Hz, so ask for 60 s averages.
export const PROF = { loc: 'YPVPP', cat: 'CTD', top: 5.5, bottom: 8 };

export function profilerRows(j) {
  const sd = (j && j.sensorData) || [];
  const get = (code) => { const s = sd.find((x) => x.propertyCode === code); return (s && s.data) || {}; };
  const dep = get('depth'), tmp = get('seawatertemperature');
  const depth = new Map();
  (dep.sampleTimes || []).forEach((ts, i) => { const v = dep.values[i]; if (typeof v === 'number' && isFinite(v)) depth.set(ts, v); });
  const hours = new Map();
  (tmp.sampleTimes || []).forEach((ts, i) => {
    const v = tmp.values[i], d = depth.get(ts), t = Date.parse(ts);
    if (typeof v !== 'number' || !isFinite(v) || d == null || d < PROF.top || d >= PROF.bottom || !isFinite(t)) return;
    const h = Math.floor(t / 36e5) * 36e5;
    (hours.get(h) || hours.set(h, []).get(h)).push(v);
  });
  const med = (a) => { a.sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  return [...hours].sort((a, b) => a[0] - b[0]).map(([h, vs]) => ['prof_t', h, Math.round(med(vs) * 1e4) / 1e4]);
}

export async function fetchProfiler(env, from, to) {
  const q = new URLSearchParams({ locationCode: PROF.loc, deviceCategoryCode: PROF.cat, propertyCode: 'seawatertemperature,depth',
    dateFrom: from, resamplePeriod: '60', resampleType: 'avg', rowLimit: '100000', token: env.ONC_TOKEN });
  if (to) q.set('dateTo', to);
  const res = await fetch('https://data.oceannetworks.ca/api/scalardata/location?' + q, { headers: { 'User-Agent': 'glow-forecast (oceanglow.net)' } });
  if (!res.ok) throw new Error(`prof_t: HTTP ${res.status}`);
  return profilerRows(JSON.parse((await res.text()).replace(/-?\b(NaN|nan|Infinity)\b/g, 'null')));
}

export async function refresh(env) {
  if (!env.ONC_TOKEN) return { skipped: 'no ONC_TOKEN' };
  const have = await env.DB.prepare("SELECT COUNT(*) AS n FROM obs WHERE series = 'wind' AND t > ?1").bind(Date.now() - 4 * 864e5).first();
  const since = have && have.n >= 72 ? '-PT6H' : '-P4D';   // backfill four days the first time
  const out = {};
  for (const sd of SERIES) {
    try {
      const rows = await fetchSeries(env, sd, since);
      if (rows.length) await env.DB.batch(rows.map((r) => env.DB.prepare(
        'INSERT INTO obs (series, t, v) VALUES (?1, ?2, ?3) ON CONFLICT (series, t) DO UPDATE SET v = excluded.v').bind(...r)));
      out[sd[0]] = rows.length;
    } catch (err) { out[sd[0]] = String(err.message || err); }
  }
  try {
    const hp = await env.DB.prepare("SELECT COUNT(*) AS n FROM obs WHERE series = 'prof_t' AND t > ?1").bind(Date.now() - 2 * 864e5).first();
    const rows = await fetchProfiler(env, hp && hp.n ? '-PT26H' : '-P3D');
    if (rows.length) await env.DB.batch(rows.map((r) => env.DB.prepare(
      'INSERT INTO obs (series, t, v) VALUES (?1, ?2, ?3) ON CONFLICT (series, t) DO UPDATE SET v = excluded.v').bind(...r)));
    out.prof_t = rows.length;
  } catch (err) { out.prof_t = String(err.message || err); }
  return out;
}

export async function latest(env) {
  // Five days of everything, plus 22 days of the SalishSeaCast model series (the page looks back 5 to 20 days for diatoms).
  const now = Date.now();
  const { results } = await env.DB.prepare(
    "SELECT series, t, v FROM obs WHERE t > ?1 OR (series LIKE 'ssc\\_%' ESCAPE '\\' AND t > ?2) ORDER BY t"
  ).bind(now - 5 * 864e5, now - 22 * 864e5).all();
  const series = {};
  for (const r of results) (series[r.series] ||= []).push([r.t, Math.round(r.v * 1e4) / 1e4]);
  return { source: 'Ocean Networks Canada; SalishSeaCast (UBC)', series };
}
