// Works out today's odds for every location by running the live forecast pages with fresh weather.
// "Today" is the calendar date at each location, so it also works before noon there.
// usage: node odds.mjs   (writes odds.json)
import fs from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
const BASE = 'https://oceanglow.net/forecast/', V = JSON.parse(fs.readFileSync('sites.json', 'utf8'));
const localDate = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());

async function odds(id, tz) {
  const date = localDate(tz), url = `${BASE}${id}/?embed=1&date=${date}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('page ' + res.status);
  let html = await res.text();
  if (!html.includes('const EMBED=window.parent!==window&&')) throw new Error('the page changed: EMBED line not found');
  html = html.replace('const EMBED=window.parent!==window&&', `window.whyTonight=()=>{const M=modelFor(state.day),n=M.n;return JSON.stringify({day:state.day,season:M.s.pct,dark:n.pct,moon:n.ill.frac,cloud:n.cloud,weather:M.c.mult,wind:M.c.Uv,from:n.best?fmtT(n.best.a):null,to:n.best?fmtT(n.best.b):null})};const EMBED=`);
  let got = null, dom;
  const done = new Promise((ok) => {
    dom = new JSDOM(html, { url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
      beforeParse(w) {
        w.fetch = (u, o = {}) => fetch(new URL(u, url), { method: o.method, headers: { Origin: 'https://oceanglow.net' }, signal: AbortSignal.timeout(20000) });
        w.matchMedia = () => ({ matches: false, addEventListener() {} });
        w.postMessage = (m) => { if (m && m.glow) { got = m; if (m.wx !== 'loading' && m.rep) ok(); } };
      } });
  });
  await Promise.race([done, new Promise((r) => setTimeout(r, 30000))]);
  await new Promise((r) => setTimeout(r, 1500)); // let the last inputs (sea temperature, measurements) arrive
  try {
    if (!got) throw new Error('no odds from the page');
    if (got.wx !== 'ok') throw new Error('no fresh weather (' + got.wx + ')');
    const x = dom.window.whyTonight();
    // p is what visitors see (capped at 95 once the pages do that); raw is the same odds without the cap
    return { id, p: Math.round(got.p * 100), raw: Math.round((got.raw ?? got.p) * 100), ...JSON.parse(x) };
  } finally { dom.window.close(); }
}

const ids = Object.keys(V), out = [], failed = [];
async function worker() {
  for (let id; (id = ids.shift());) {
    let err;
    for (let k = 0; k < 2; k++) { try { out.push(await odds(id, V[id])); err = null; break; } catch (e) { err = e; } }
    if (err) failed.push({ id, error: err.message });
  }
}
await Promise.all(Array.from({ length: 5 }, worker));
out.sort((a, b) => b.raw - a.raw);
fs.writeFileSync('odds.json', JSON.stringify({ generated: new Date().toISOString(), request: fs.readFileSync('request.txt', 'utf8').trim(), odds: out, failed }, null, 1) + '\n');
console.log(out.map((o) => `${o.id} ${o.p}% ${o.day}`).join('\n'), failed);
process.exit(0);
