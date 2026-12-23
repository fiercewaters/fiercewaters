// Saves tonight's Pingtan forecast, as the public page shows it, to one CSV row.
// Run by .github/workflows/forecast-log.yml. Usage: node log.mjs <csv path> [page base URL]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const out = process.argv[2], base = (process.argv[3] || 'https://oceanglow.net/forecast/pingtan/').replace(/\/?$/, '/');
const chrome = process.env.CHROME || '/usr/bin/google-chrome';
const b = await puppeteer.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const net = { wx: null, marine: null, reports: null };
async function open(path) {
  const p = await b.newPage(); const errs = []; net.wx = net.marine = null;
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('response', (r) => { const u = r.url();
    if (u.includes('marine-api.open-meteo.com')) net.marine = r.status();
    else if (u.includes('api.open-meteo.com')) net.wx = r.status();
    else if (u.includes('/reports?')) net.reports = r.status(); });
  p.on('requestfailed', (r) => { const u = r.url();
    if (u.includes('marine-api.open-meteo.com')) net.marine = 'failed';
    else if (u.includes('api.open-meteo.com')) net.wx = 'failed'; });
  if (process.env.MOCK) await (await import(process.env.MOCK)).default(p);
  await p.goto(base + path, { waitUntil: 'load', timeout: 90000 });
  // The bot check and analytics keep connections open, so wait for the weather answers instead of network quiet.
  for (let i = 0; i < 60 && (net.wx == null || net.marine == null); i++) await new Promise((r) => setTimeout(r, 500));
  await new Promise((r) => setTimeout(r, 4000));
  return { p, errs };
}
const { p: home, errs: e1 } = await open('');
const tonight = await home.evaluate(() => {
  const g = (id) => { const el = document.getElementById(id); return el ? el.textContent.trim() : ''; };
  const night = nightKey(), M = modelFor(night);
  const parts = partsOf(M.c).map((x) => ({ k: x.k, w: x.w, s: Math.round(x.s * 1000) / 1000, src: x.src, t: x.t }));
  return { night, shown: g('gAll'), season: g('gSea'), dark: g('gDark'), cond: g('gCon'), reports: g('gRep'), verdict: g('verdict'),
    model: Math.round(M.model * 1000) / 1000, mult: Math.round(M.c.mult * 1000) / 1000, parts };
});
const { p: ol, errs: e2 } = await open('outlook.html');
const week = await ol.evaluate(() => [...document.querySelectorAll('#wkTable tr')].map((tr) => [...tr.cells].map((c) => c.textContent.trim()).join(' | ')).filter(Boolean));
await b.close();

const cols = ['fetched_utc', 'night', 'shown', 'season', 'darkness', 'conditions', 'reports', 'model', 'cond_mult', 'verdict',
  'weather_http', 'marine_http', 'reports_http', 'page_errors', 'factors_json', 'week'];
const row = [new Date().toISOString(), tonight.night, tonight.shown, tonight.season, tonight.dark, tonight.cond, tonight.reports,
  tonight.model, tonight.mult, tonight.verdict, net.wx ?? 'none', net.marine ?? 'none', net.reports ?? 'none',
  [...e1, ...e2].join(' / '), JSON.stringify(tonight.parts), week.join(' // ')];
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""').replace(/\n/g, ' ') + '"' : s; };
if (!fs.existsSync(out)) fs.writeFileSync(out, cols.join(',') + '\n');
fs.appendFileSync(out, row.map(q).join(',') + '\n');
console.log(`${tonight.night}: shown ${tonight.shown}, season ${tonight.season}, darkness ${tonight.dark}, conditions ${tonight.cond}; weather ${net.wx}, marine ${net.marine}`);
console.log(week.join('\n'));
