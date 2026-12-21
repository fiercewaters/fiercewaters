// Run with: node test/screen.test.mjs
import { screen } from '../src/screen.js';
import { nightKey } from '../src/night.js';
import assert from 'node:assert/strict';

const cases = [
  ['', 3, null],
  ['Swished my hand off the end of C dock, a few tiny sparks', 2, 'plausible'],
  ['Paddle strokes lit up green-blue near the launch', 3, 'plausible'],
  ['Nothing tonight, too bright from the moon', 0, 'plausible'],
  ['WHOLE BAY GLOWING LIKE AVATAR lol whales too', 5, 'implausible'],
  ['f*** this', 5, 'abusive'],
  ['what a load of shit', 1, 'abusive'],
  ['check out my site www.example.com', 3, 'abusive'],
  ['call me 250 555 1234', 3, 'abusive'],
  ['email me at someone@example.com', 3, 'abusive'],
  ['follow @glowguy', 3, 'abusive'],
  ['rainbow glow everywhere', 5, 'implausible'],
  ['the whales were glowing', 5, 'implausible'],
  ['didn\'t see anything', 5, 'implausible'],
  ['amazing bright glow everywhere', 0, 'plausible'],
  ['Nothing. The moon was so bright and the marina lights were white light everywhere', 0, 'plausible'],
  ['testing the water by hand off the dock, no sparks', 0, 'plausible'],
  ['NOTHING AT ALL TONIGHT SORRY', 0, 'plausible'],
  ['f*** nothing', 0, 'abusive'],
  ['testing', 2, 'implausible'],
  ['hello there', 2, 'unclear'],
  ['Seals left glowing trails past the float', 4, 'plausible'],
  ['Dickens would have loved it, sparks off the oars', 3, 'plausible'],
  ['Brilliant blue flashes when I splashed', 5, 'plausible'],
  ['aaaaaaaaaaa', 2, 'implausible'],
  ['Moon was really bright, saw nothing', 4, 'implausible'],
  ['A few faint sparks by the dock, moon was bright', 1, 'plausible'],
  ['Moon was bright so hard to see, a few sparks off the paddle', 1, 'plausible'],
  ['Amazing, glowing everywhere', 1, 'unclear'],
  ['not very bright, some sparks', 1, 'plausible'],
  ['bright dock lights, nothing seen', 4, 'implausible'],
];
const n = screen('A few faint sparks, the full moon was out and it was cloudy', 1);
assert.deepEqual(n.notes, ['bright moon', 'cloudy']);
assert.equal(screen('sparks off the paddle', 2).notes, undefined);
let fail = 0;
for (const [t, s, want] of cases) {
  const got = screen(t, s);
  const v = got ? got.verdict : null;
  const ok = v === want;
  if (!ok) fail++;
  console.log(ok ? 'ok  ' : 'FAIL', JSON.stringify(t), s, '->', v, got ? `(${got.reason})` : '', ok ? '' : `wanted ${want}`);
}
// Night boundaries, Vancouver time (UTC-7 in Nov 2026).
assert.equal(nightKey(Date.parse('2026-11-26T19:00:00Z')), '2026-11-26'); // noon local
assert.equal(nightKey(Date.parse('2026-11-27T06:00:00Z')), '2026-11-26'); // 11 PM local
assert.equal(nightKey(Date.parse('2026-11-27T18:59:00Z')), '2026-11-26'); // 11:59 AM next day
assert.equal(nightKey(Date.parse('2026-11-27T19:00:00Z')), '2026-11-27'); // noon next day
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
