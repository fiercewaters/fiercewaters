// Tests for reporting past nights and for the saved odds, on a real (in-memory) SQLite database. Run: node test/nights.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { refreshOdds } from '../src/odds.js';
import { nightKey } from '../src/night.js';

const db = new DatabaseSync(':memory:');
const dir = new URL('../migrations/', import.meta.url);
for (const f of fs.readdirSync(dir).sort()) db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
const DB = {
  prepare(sql) {
    const st = db.prepare(sql); let args = {};
    const o = { bind(...a) { args = Object.fromEntries(a.map((v, i) => [`?${i + 1}`, v])); return o; },
      all: async () => ({ results: st.all(args) }), first: async () => st.get(args) || null, run: async () => ({ meta: { changes: st.run(args).changes } }) };
    return o;
  },
  batch: (l) => Promise.all(l.map((s) => s.run())),
};
const env = { DB, ALLOW_NO_TURNSTILE: 'true', ADMIN_KEY: 'k'.repeat(40) };
const site = 'jervis-bay', cur = nightKey(Date.now(), 'Australia/Sydney');
const back = (d) => new Date(Date.parse(cur) - d * 864e5).toISOString().slice(0, 10);
const send = async (o, client = 'a'.repeat(20)) => {
  const r = await worker.fetch(new Request('https://w.example/reports', { method: 'POST', headers: { Origin: 'https://oceanglow.net' },
    body: JSON.stringify({ site, client, score: 3, where: 'dock', ...o }) }), env);
  return { status: r.status, ...(await r.json()) };
};
const nights = () => db.prepare('SELECT night FROM reports ORDER BY night').all().map((r) => r.night);
const later = () => db.exec('UPDATE reports SET at = at - 60000');

// No night: the current one, as before. Past nights are filed where they belong.
let r = await send({}); assert.equal(r.status, 200); assert.equal(r.report.night, cur);
r = await send({ night: back(3) }); assert.equal(r.status, 200); assert.equal(r.report.night, back(3)); assert.equal(r.count, 1);
r = await send({ night: back(7) }); assert.equal(r.status, 200);
assert.deepEqual(nights(), [back(7), back(3), cur]);
// Too old, not yet, or not a date.
for (const night of [back(8), back(-1), '2026-13-45', 'x', 5, ['2026-12-20']]) assert.equal((await send({ night })).status, 400, String(night));
assert.equal((await send({ night: back(1), was: back(20) })).status, 400);
// Moving a report leaves nothing behind, and touches nobody else's.
await send({ night: back(3) }, 'b'.repeat(20)); later();
r = await send({ night: back(2), was: back(3), score: 1 }); assert.equal(r.status, 200);
assert.deepEqual(nights(), [back(7), back(3), back(2), cur]);
assert.equal(db.prepare('SELECT client FROM reports WHERE night = ?').get(back(3)).client, 'b'.repeat(20));
// A report marked false stays marked, and stays put.
db.exec(`UPDATE reports SET removed = 1 WHERE night = '${back(2)}'`); later();
await send({ night: back(1), was: back(2) }); assert.ok(nights().includes(back(2)));

// Odds: saved by night, the newest wins, odd rows are skipped.
const file = (at, sites) => async () => new Response(JSON.stringify({ generated: new Date(at).toISOString(), sites }));
const S = { [site]: 'Australia/Sydney' }, now = Date.now();
assert.deepEqual(await refreshOdds(env, S, file(now, { [site]: { p: 0.8, c: 0.6, d: cur }, nowhere: { p: 0.5, c: 0.5, d: cur } })), { rows: 1 });
await refreshOdds(env, S, file(now - 36e5, { [site]: { p: 0.1, c: 0.1, d: cur } }));
assert.deepEqual({ ...db.prepare('SELECT shown, model FROM odds WHERE site = ? AND night = ?').get(site, cur) }, { shown: 0.8, model: 0.6 });
assert.deepEqual(await refreshOdds(env, S, file(now, { [site]: { p: 0.8 } })), { rows: 0 });
assert.deepEqual(await refreshOdds(env, S, async () => new Response('', { status: 404 })), { error: 404 });
// The private history shows them beside the report.
const h = await (await worker.fetch(new Request(`https://w.example/admin/history?site=${site}`, { headers: { Authorization: `Bearer ${env.ADMIN_KEY}` } }), env)).json();
assert.equal(h.reports.find((x) => x.night === cur).odds_model, 0.6);
console.log('night and odds tests passed');
