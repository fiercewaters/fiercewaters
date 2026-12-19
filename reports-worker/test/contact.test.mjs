// Tests for the contact form. Run: node test/contact.test.mjs
import assert from 'node:assert/strict';
import worker from '../src/index.js';
let rows = [], count = 0;
const allRows = async () => ({ results: rows.map((r, i) => ({ id: i, at: r[0], page: r[1], name: r[2], reply_to: r[3], message: r[4] })) });
const DB = { prepare(sql) { return { all: allRows, bind(...a) { return {
  first: async () => ({ n: sql.includes('ip_hash') ? rows.filter((r) => r[5] === a[0]).length : count }),
  run: async () => { rows.push(a); }, all: async () => ({ results: rows.map((r, i) => ({ id: i, at: r[0], page: r[1], name: r[2], reply_to: r[3], message: r[4] })) }) }; } }; } };
const env = { DB, ALLOW_NO_TURNSTILE: 'true', ADMIN_KEY: 'x'.repeat(30) };
const post = (body, origin = 'https://oceanglow.net') => worker.fetch(new Request('https://w.example/contact', { method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': '1.2.3.4' }, body: JSON.stringify(body) }), env);
assert.equal((await post({ message: 'Hello there, love the site' }, 'https://evil.example')).status, 403);
assert.equal((await post({ message: 'hi' })).status, 400);
assert.equal((await post({ message: 'Hello there', replyTo: 'not an email' })).status, 400);
assert.equal((await post({ message: 'Hello there', replyTo: 'a@b.co', name: ' Pat ', page: 'brentwood-bay' })).status, 200);
assert.deepEqual(rows[0].slice(1, 5), ['brentwood-bay', 'Pat', 'a@b.co', 'Hello there']);
assert.equal((await post({ message: 'Second one', page: '../x' })).status, 200); assert.equal(rows[1][1], '');
assert.equal((await post({ message: 'Third one' })).status, 200);
assert.equal((await post({ message: 'Fourth one' })).status, 429);
const r = await worker.fetch(new Request('https://w.example/admin/messages', { headers: { Authorization: 'Bearer ' + 'x'.repeat(30) } }), env);
assert.equal(r.status, 200); assert.equal((await r.json()).count, 3);
assert.equal((await worker.fetch(new Request('https://w.example/admin/messages'), env)).status, 401);
console.log('contact tests passed');
