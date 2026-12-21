// Tests for the private history and the public date limit. Run: node test/admin.test.mjs
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { nightKey } from '../src/night.js';

const rows = [
  { site: 'brentwood-bay', night: '2026-12-01', score: 3, location: 'dock', at: 1, text: 'blue trails by the dock', verdict: 'plausible', reason: '' },
  { site: 'tomales-bay', night: '2026-11-20', score: 0, location: 'inlet', at: 2, text: '', verdict: null, reason: null },
];
let lastSql = '', lastArgs = [];
const DB = { prepare(sql) { lastSql = sql; return { bind(...a) { lastArgs = a; return { all: async () => ({ results: rows.filter((r) => !a[0] || r.site === a[0]) }), first: async () => null }; } }; } };
const get = (path, headers = {}, env = {}) => worker.fetch(new Request('https://w.example' + path, { headers }), { DB, ...env });

// Switched off without the secret.
assert.equal((await get('/admin/history', { Authorization: 'Bearer x' })).status, 503);
// Wrong or missing key.
const KEY = 'k'.repeat(40);
assert.equal((await get('/admin/history', {}, { ADMIN_KEY: KEY })).status, 401);
assert.equal((await get('/admin/history', { Authorization: 'Bearer ' + 'k'.repeat(39) }, { ADMIN_KEY: KEY })).status, 401);
// The key in the URL does nothing.
assert.equal((await get('/admin/history?key=' + KEY, {}, { ADMIN_KEY: KEY })).status, 401);
// Right key: all reports, notes included; and one site.
let r = await get('/admin/history', { Authorization: 'Bearer ' + KEY }, { ADMIN_KEY: KEY });
assert.equal(r.status, 200); let j = await r.json(); assert.equal(j.count, 2); assert.equal(j.reports[0].text, 'blue trails by the dock');
assert.equal(r.headers.get('Cache-Control'), 'no-store');
j = await (await get('/admin/history?site=tomales-bay&from=2026-11-01', { Authorization: 'Bearer ' + KEY }, { ADMIN_KEY: KEY })).json();
assert.equal(j.count, 1); assert.deepEqual(lastArgs, ['tomales-bay', '2026-11-01', '2999-12-31']);
assert.equal((await get('/admin/history?site=nowhere', { Authorization: 'Bearer ' + KEY }, { ADMIN_KEY: KEY })).status, 400);
// The page itself has no data in it and is not indexed.
r = await get('/admin'); assert.equal(r.status, 200); assert.equal(r.headers.get('X-Robots-Tag'), 'noindex');
assert.ok(!(await r.text()).includes('blue trails'));

// Public list: recent nights are served, old ones are not.
const cur = nightKey(Date.now(), 'America/Vancouver');
const back = (d) => new Date(Date.parse(cur) - d * 864e5).toISOString().slice(0, 10);
lastSql = ''; await get(`/reports?site=brentwood-bay&night=${back(7)}`); assert.match(lastSql, /FROM reports/);
lastSql = ''; j = await (await get(`/reports?site=brentwood-bay&night=${back(30)}`)).json();
assert.equal(lastSql, ''); assert.deepEqual(j.reports, []);
lastSql = ''; await get(`/reports?site=brentwood-bay&night=2020-01-01`); assert.equal(lastSql, '');
console.log('admin tests passed');
// A secret saved with a trailing line break, and a key typed with phone smart quotes, still match.
{ const env = { ADMIN_KEY: "it's-a-key\n" };
  assert.equal((await get('/admin/history', { Authorization: 'Bearer ' + encodeURIComponent('it\u2019s-a-key') }, env)).status, 200);
  assert.equal((await get('/admin/history', { Authorization: 'Bearer its-a-key' }, env)).status, 401); }
console.log('admin key tidy tests passed');
{ const env = { ADMIN_KEY: 'p%ss é' };
  assert.equal((await get('/admin/history', { Authorization: 'Bearer ' + encodeURIComponent('p%ss é') }, env)).status, 200); }
console.log('admin key encoding tests passed');
// Mark a report false and restore it.
{ let upd = null;
  const DB2 = { prepare(sql) { return { bind(...a) { return { run: async () => { upd = { sql, a }; return { meta: { changes: a[1] === '2026-12-01' ? 1 : 0 } }; } }; } }; } };
  const post = (body, key) => worker.fetch(new Request('https://w.example/admin/remove', { method: 'POST', headers: key ? { Authorization: 'Bearer ' + key } : {}, body: JSON.stringify(body) }), { DB: DB2, ADMIN_KEY: KEY });
  const good = { site: 'brentwood-bay', night: '2026-12-01', client: 'abcdefghijklmnop1234', removed: true };
  assert.equal((await post(good)).status, 401);
  assert.equal((await post(good, KEY)).status, 200); assert.match(upd.sql, /SET removed/); assert.deepEqual(upd.a, ['brentwood-bay', '2026-12-01', 'abcdefghijklmnop1234', 1]);
  assert.equal((await post({ ...good, removed: false }, KEY)).status, 200); assert.equal(upd.a[3], 0);
  assert.equal((await post({ ...good, night: '2026-12-02' }, KEY)).status, 404);
  assert.equal((await post({ ...good, site: 'nowhere' }, KEY)).status, 400);
  lastSql = ''; await get(`/reports?site=brentwood-bay&night=${back(1)}`); assert.match(lastSql, /removed = 0/);
  console.log('admin remove tests passed'); }
// Weekly counts for the list page.
{ const DB3 = { prepare(sql) { return { bind(...a) { return { all: async () => ({ results: [{ site: 'brentwood-bay', n: 3 }, { site: 'krabi', n: 2 }] }) }; } }; } };
  const r = await worker.fetch(new Request('https://w.example/counts'), { DB: DB3 });
  const j = await r.json(); assert.equal(j.week, 5); assert.equal(j.sites.krabi, 2);
  console.log('counts tests passed'); }
