// Works out tonight's odds for every location by loading the live list page in headless Chrome
// (each forecast page computes its own odds, as in a visitor's browser), then writes them to one small file
// that the list page reads, so the map and cards fill in at once.
// usage: node tools/odds.mjs https://oceanglow.net/forecast/ forecast/odds.json
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, out] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const p = await b.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(base + '?live=1', { waitUntil: 'load', timeout: 60000 });
const n = await p.evaluate(() => JSON.parse(document.getElementById('sites').textContent).length);
await p.waitForFunction((n) => window.glowOdds && Object.keys(window.glowOdds).length >= n, { timeout: 240000, polling: 1000 }, n).catch(() => {});
const odds = await p.evaluate(() => window.glowOdds || {});
await b.close();
const sites = {};
for (const [id, o] of Object.entries(odds)) if (typeof o.p === 'number') sites[id] = { p: Math.round(o.p * 1000) / 1000, seen: !!o.seen, ...(typeof o.m === 'number' ? { m: Math.round(o.m * 1000) / 1000 } : {}),
  // the evening these odds are for, and the odds from conditions alone (no visitor reports), for checking the forecast later
  ...(typeof o.c === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(o.d) ? { d: o.d, c: Math.round(o.c * 1000) / 1000 } : {}) };
console.log(`${Object.keys(sites).length} of ${n} locations`, errs.length ? `page errors: ${errs.join('; ')}` : '');
if (Object.keys(sites).length < n / 2) { console.error('Too few locations worked out; keeping the old file.'); process.exit(1); }
fs.writeFileSync(out, JSON.stringify({ generated: new Date().toISOString(), sites }) + '\n');
