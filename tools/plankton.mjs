// Reads the live plankton camera (Imaging FlowCytobot) at Scripps Pier for the La Jolla page and saves daily values.
// usage: node tools/plankton.mjs forecast/la-jolla/live.json [end-date YYYY-MM-DD, for tests]
// Source: California Imaging FlowCytobot Network, https://ifcb.caloos.org (un-reviewed automatic classification).
// Method: an image counts when its top class is a glowing plankton with a score of 0.5 or more; counts are divided by the
// volume of water analysed. Up to 4 samples a day (one per 6 hours). Values run far below hand counts, so use them as levels.
import fs from 'node:fs';
const [out, end] = process.argv.slice(2);
const API = 'https://ifcb.caloos.org', DS = 'scripps-pier-ifcb-183', DAYS = 16, SLOT = 6 * 36e5;
const LING = new Set(['Lingulodinium_polyedra']);
const TRIPOS = new Set(['Tripos', 'Tripos_balechii', 'Tripos_furca', 'Tripos_fusus', 'Tripos_lineatus']);
const get = async (path) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(API + path, { signal: AbortSignal.timeout(60000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r;
    } catch (e) { if (i >= 2) throw e; await new Promise((f) => setTimeout(f, 3000 * (i + 1))); }
  }
};
export function countGlow(csv) {
  const lines = csv.trim().split('\n'), head = lines[0].split(',').map((s) => s.trim());
  if (head[0] !== 'pid' || !head.some((c) => LING.has(c)) || !head.some((c) => TRIPOS.has(c))) throw new Error('the classifier columns changed');
  let l = 0, t = 0;
  for (const line of lines.slice(1)) {
    const v = line.split(','); let bi = 0, b = -1;
    for (let i = 1; i < v.length; i++) if (+v[i] > b) { b = +v[i]; bi = i; }
    if (b >= 0.5) { if (LING.has(head[bi])) l++; else if (TRIPOS.has(head[bi])) t++; }
  }
  return { l, t };
}
const time = (pid) => Date.parse(pid.replace(/^D(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)_.*$/, '$1-$2-$3T$4:$5:$6Z'));
async function main() {
  const now = end ? Date.parse(end + 'T23:59:59Z') : Date.now(), d = (t) => new Date(t).toISOString().slice(0, 10);
  let old = {}; try { old = JSON.parse(fs.readFileSync(out, 'utf8')); } catch {}
  const have = new Map((old.samples || []).map((s) => [s[0], s]));
  const r = await get(`/${DS}/api/feed/temperature/start/${d(now - DAYS * 864e5)}/end/${d(now + 864e5)}`);
  const pids = (r ? await r.json() : []).map((x) => x.pid.split('/').pop()).filter((p) => /^D\d{8}T\d{6}_IFCB\d+$/.test(p) && time(p) <= now).sort();
  const slots = new Map();
  for (const p of pids) { const k = Math.floor(time(p) / SLOT); (slots.get(k) || slots.set(k, []).get(k)).push(p); }
  const samples = [];
  for (const [, ps] of slots) {
    const kept = ps.find((p) => have.has(p));
    if (kept) { samples.push(have.get(kept)); continue; }
    for (const p of ps.slice(0, 3)) { // the first sample in each 6 hours that has been classified
      const c = await get(`/${DS}/${p}_class_scores.csv`); if (!c) continue;
      const g = countGlow(await c.text()), ml = parseFloat((await (await get(`/api/bin/${p}`)).json()).ml_analyzed);
      if (!(ml > 0.5)) continue;
      samples.push([p, time(p), Math.round(1000 * g.l / ml), Math.round(1000 * g.t / ml)]); break;
    }
  }
  const j = { source: 'California Imaging FlowCytobot Network, Scripps Pier (IFCB183)', generated: new Date(now).toISOString(), samples };
  fs.writeFileSync(out, JSON.stringify(j) + '\n');
  console.log(`${samples.length} samples, ${samples.filter((s) => !have.has(s[0])).length} new, latest ${samples.length ? new Date(samples.at(-1)[1]).toISOString() : 'none'}`);
}
if (process.argv[1] && process.argv[1].endsWith('plankton.mjs')) main().catch((e) => { console.error(e.message + '. Keeping the old file.'); process.exit(1); });
