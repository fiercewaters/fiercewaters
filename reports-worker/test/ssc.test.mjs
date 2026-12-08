import assert from 'node:assert/strict';
import { parseCsv } from '../src/ssc.js';
const csv = 'time,depth,gridY,gridX,temperature,salinity\nUTC,m,count,count,deg C,g kg-1\n2026-12-07T23:30:00Z,0.5000003,337,202,8.912,27.104\n';
assert.deepEqual(parseCsv(csv, { temperature: 'ssc_t', salinity: 'ssc_s' }),
  [['ssc_t', Date.UTC(2026, 11, 7, 23), 8.912], ['ssc_s', Date.UTC(2026, 11, 7, 23), 27.104]]);
const two = 'time,depth,gridY,gridX,diatoms\nUTC,m,count,count,mmol m-3\n2026-12-06T23:30:00Z,0.5,337,202,0.012\n2026-12-07T23:30:00Z,0.5,337,202,NaN\n';
assert.deepEqual(parseCsv(two, { diatoms: 'ssc_diat' }), [['ssc_diat', Date.UTC(2026, 11, 6, 23), 0.012]]);
assert.deepEqual(parseCsv('Error {\n}', { diatoms: 'ssc_diat' }), []);
console.log('ssc: all passed');
