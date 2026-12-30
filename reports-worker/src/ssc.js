// Hourly fetch of the SalishSeaCast nowcast (UBC) for the model cell nearest the Brentwood Bay docks.
// Only the latest hour is requested: time-range queries are slow on the server (about 10 s per model day).
// Values stay in the model's own units (conservative temperature, reference salinity in g/kg, mmol N/m3)
// and are scored on the page against the model's own normals, never against measurements.

const ERDDAP = 'https://salishsea.eos.ubc.ca/erddap/griddap/';
const CELL = '[0][337][202]';  // surface layer (0.5 m), gridY 337, gridX 202
const CELL_PG = '[0][133][243]';  // Port Gamble Bay, Puget Sound (47.8452 N, 122.5775 W), surface layer
const QUERIES = [
  ['ubcSSg3DPhysicsFields1hV21-11', { temperature: 'ssc_t', salinity: 'ssc_s' }],
  ['ubcSSg3DBiologyFields1hV21-11', { diatoms: 'ssc_diat', flagellates: 'ssc_flag' }],
  ['ubcSSg3DPhysicsFields1hV21-11', { temperature: 'ssc_pg_t' }, CELL_PG],  // the Puget Sound page scores this one
];
const UA = { 'User-Agent': 'glow-forecast (oceanglow.net)' };

// ERDDAP CSV: header row, units row, then data rows. Returns [series, hour, value] rows.
export function parseCsv(text, names) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 3) return [];
  const head = lines[0].split(',').map((s) => s.trim()), ti = head.indexOf('time');
  const rows = [];
  for (const line of lines.slice(2)) {
    const c = line.split(','), t = Date.parse(c[ti]);
    if (!isFinite(t)) continue;
    for (const [col, series] of Object.entries(names)) {
      const v = parseFloat(c[head.indexOf(col)]);
      if (head.indexOf(col) >= 0 && isFinite(v)) rows.push([series, Math.floor(t / 36e5) * 36e5, v]);
    }
  }
  return rows;
}

async function getCsv(ds, names, time, cell = CELL) {
  const q = Object.keys(names).map((v) => `${v}[${time}]${cell}`).join(',');
  const res = await fetch(`${ERDDAP}${ds}.csv?${q}`, { headers: UA });
  if (!res.ok) throw new Error(`${ds}: HTTP ${res.status}`);
  return parseCsv(await res.text(), names);
}

async function store(env, rows) {
  if (rows.length) await env.DB.batch(rows.map((r) => env.DB.prepare(
    'INSERT INTO obs (series, t, v) VALUES (?1, ?2, ?3) ON CONFLICT (series, t) DO UPDATE SET v = excluded.v').bind(...r)));
}

export async function refreshSsc(env, now = Date.now()) {
  const out = {};
  for (const [ds, names, cell] of QUERIES) {
    const key = ds + (cell ? ' ' + cell : '');
    try { const rows = await getCsv(ds, names, '(last)', cell); await store(env, rows); out[key] = rows.length; }
    catch (err) { out[key] = String(err.message || err); }
  }
  // Once a day, if the diatom history is short, backfill one value a day for the last 21 days (a few minutes on the server).
  if (new Date(now).getUTCHours() === 10) {
    try {
      const have = await env.DB.prepare("SELECT COUNT(DISTINCT t / 86400000) AS n FROM obs WHERE series = 'ssc_diat' AND t > ?1").bind(now - 21 * 864e5).first();
      if (!have || have.n < 15) {
        const rows = await getCsv('ubcSSg3DBiologyFields1hV21-11', { diatoms: 'ssc_diat' }, 'last-504:24:last');
        await store(env, rows); out.backfill = rows.length;
      }
    } catch (err) { out.backfill = String(err.message || err); }
  }
  return out;
}
