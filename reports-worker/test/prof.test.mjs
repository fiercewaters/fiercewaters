// Tests the Pat Bay profiler parser (prof_t). Run: node test/prof.test.mjs
// With ONC_TOKEN set it also pulls Dec 19 to 21 2026 from Ocean Networks Canada and checks the median is near 10.1 °C.
import assert from 'node:assert/strict';
import { profilerRows, fetchProfiler } from '../src/onc.js';
const T = (m) => new Date(Date.UTC(2026, 11, 20, 3, m)).toISOString();
const j = { sensorData: [
  { propertyCode: 'seawatertemperature', data: { sampleTimes: [T(0), T(1), T(2), T(3), T(4), T(70)], values: [9.0, 10.0, 11.0, 12.0, null, 9.5] } },
  { propertyCode: 'depth', data: { sampleTimes: [T(0), T(1), T(2), T(3), T(4), T(70)], values: [5.4, 6.0, 7.9, 8.0, 6.5, 7.0] } },
] };
const rows = profilerRows(j);
assert.deepEqual(rows, [['prof_t', Date.UTC(2026, 11, 20, 3), 10.5], ['prof_t', Date.UTC(2026, 11, 20, 4), 9.5]]);
assert.deepEqual(profilerRows({}), []);
console.log('prof parser: ok');
if (process.env.ONC_TOKEN) {
  const r = await fetchProfiler({ ONC_TOKEN: process.env.ONC_TOKEN.trim() }, '2026-12-19T00:00:00.000Z', '2026-12-21T00:00:00.000Z');
  const vs = r.map((x) => x[2]).sort((a, b) => a - b), med = vs[vs.length >> 1];
  console.log(`prof live check: ${r.length} hourly rows, median ${med} °C`, JSON.stringify(r));
  assert.ok(r.length >= 1 && med > 9 && med < 11.5);
}
