// Run with: node test/ai.test.mjs  (no network: the API is faked)
import assert from 'node:assert/strict';
import { aiScreen } from '../src/ai.js';

let sent = null;
const reply = (obj, stop = 'end_turn') => async (url, init) => {
  sent = { url: String(url), body: JSON.parse(init.body), headers: init.headers };
  return new Response(JSON.stringify({
    id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: stop,
    content: [{ type: 'text', text: JSON.stringify(obj) }], usage: { input_tokens: 300, output_tokens: 30 },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

// No key: off, no call.
globalThis.fetch = async () => { throw new Error('should not be called'); };
assert.equal(await aiScreen({}, { text: 'sparks', score: 2, where: 'dock', site: 'brentwood-bay' }), null);

// A normal answer, with an unknown note dropped.
globalThis.fetch = reply({ verdict: 'plausible', reason: 'faint glow, bright moon', notes: ['bright moon', 'aliens'] });
let r = await aiScreen({ ANTHROPIC_API_KEY: 'test' }, { text: 'Moon was bright, a few faint sparks', score: 1, where: 'dock', site: 'toyama-bay' });
assert.deepEqual(r, { verdict: 'plausible', reason: 'faint glow, bright moon', notes: ['bright moon'] });
assert.equal(sent.body.model, 'claude-haiku-5-5');
assert.match(sent.body.messages[0].content, /firefly squid/);
assert.match(sent.body.messages[0].content, /<description>\nMoon was bright/);
assert.equal(sent.body.output_config.effort, 'low');

// Cut off or refused: fall back to the rules.
globalThis.fetch = reply({ verdict: 'plausible', reason: '', notes: [] }, 'refusal');
assert.equal(await aiScreen({ ANTHROPIC_API_KEY: 'test' }, { text: 'x', score: 2, where: 'dock', site: 'holbox' }), null);
// API error: fall back.
globalThis.fetch = async () => new Response('{"type":"error","error":{"type":"authentication_error","message":"bad key"}}', { status: 401, headers: { 'content-type': 'application/json' } });
assert.equal(await aiScreen({ ANTHROPIC_API_KEY: 'bad' }, { text: 'x', score: 2, where: 'dock', site: 'holbox' }), null);
console.log('ai tests passed');
