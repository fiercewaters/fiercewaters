// Glow forecast report service.
//   GET  /reports?site=ID&night=YYYY-MM-DD -> the reports for that location and night (defaults: Brentwood Bay, the current night)
//   GET  /counts                           -> visitor reports in the last seven nights, per location and in all
//   POST /contact                          -> contact form message, read privately on /admin (src/contact.js)
//   GET  /admin, /admin/history            -> private report history for the site owner (src/admin.js)
//   POST /admin/remove                     -> mark a report false (hidden from the public pages) or restore it
//   POST /reports                          -> add or replace this visitor's report for one of the last nights at a location
// Runs as a Cloudflare Worker with a D1 database bound as DB.

import { screen } from './screen.js';
import { aiScreen, NOTES } from './ai.js';
import { nightKey } from './night.js';
import { refresh, latest } from './onc.js';
import { refreshSsc } from './ssc.js';
import { refreshOdds } from './odds.js';
import { adminHistory, adminMessages, adminPage, adminRemove } from './admin.js';
import { contact } from './contact.js';

const ORIGINS = ['https://oceanglow.net', 'https://www.oceanglow.net', 'https://fiercewaters.com', 'https://www.fiercewaters.com'];
const WHERE = ['dock', 'inlet', 'away'];
// Locations with a forecast page, and the time zone that decides which night a report belongs to.
const SITES = { 'brentwood-bay': 'America/Vancouver', 'tomales-bay': 'America/Los_Angeles', 'laguna-grande': 'America/Puerto_Rico', 'mosquito-bay': 'America/Puerto_Rico', 'la-parguera': 'America/Puerto_Rico', 'indian-river-lagoon': 'America/New_York', 'luminous-lagoon': 'America/Jamaica', 'laguna-manialtepec': 'America/Mexico_City', 'holbox': 'America/Cancun', 'bocas-del-toro': 'America/Panama', 'paquera': 'America/Costa_Rica', 'baru': 'America/Bogota', 'jervis-bay': 'Australia/Sydney', 'gippsland-lakes': 'Australia/Melbourne', 'la-paz': 'America/Mazatlan', 'derwent-estuary': 'Australia/Hobart', 'auckland': 'Pacific/Auckland', 'muscat': 'Asia/Muscat', 'uae-east-coast': 'Asia/Dubai', 'ferry-reach': 'Atlantic/Bermuda', 'salt-river-bay': 'America/St_Thomas', 'grand-cayman-bio-bay': 'America/Cayman', 'toyama-bay': 'Asia/Tokyo', 'matsu-islands': 'Asia/Taipei', 'udupi-mangaluru': 'Asia/Kolkata', 'puget-sound': 'America/Los_Angeles', 'hong-kong': 'Asia/Hong_Kong', 'pingtan': 'Asia/Shanghai', 'krabi': 'Asia/Bangkok', 'kuala-selangor': 'Asia/Kuala_Lumpur', 'paraty': 'America/Sao_Paulo', 'la-jolla': 'America/Los_Angeles', 'zanzibar': 'Africa/Dar_es_Salaam', 'hermanus': 'Africa/Johannesburg' };
const DEFAULT_SITE = 'brentwood-bay';
const siteOf = (v) => (typeof v === 'string' && Object.hasOwn(SITES, v) ? v : null);
const RESEND_WAIT_MS = 5e3;        // a visitor can add details right after a one-tap report; each send still needs a fresh bot check
const MAX_CLIENTS_PER_IP = 3;      // different "visitors" from one connection per night
const MAX_PER_NIGHT = 2000;        // safety valve for the whole site
const MAX_BODY = 2048;             // bytes
const REPORT_DAYS = 7;             // a report can be for the current night or up to this many nights before it
const PUBLIC_DAYS = 14;            // the public list only serves recent nights; the full history is private (/admin)

export default {
  // Hourly: keep a copy of the published odds, and pull live measurements from Ocean Networks Canada and the SalishSeaCast model.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(refresh(env).then((r) => console.log('onc refresh', JSON.stringify(r))));
    ctx.waitUntil(refreshSsc(env).then((r) => console.log('ssc refresh', JSON.stringify(r))));
    ctx.waitUntil(refreshOdds(env, SITES).then((r) => console.log('odds refresh', JSON.stringify(r))));
  },

  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    const devOrigins = (env.DEV_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const allowed = ORIGINS.includes(origin) || devOrigins.includes(origin);
    const cors = allowed
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
      : { Vary: 'Origin' };

    if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    try {
      if (url.pathname === '/reports' && req.method === 'GET') return await list(url, env, cors);
      if (url.pathname === '/reports' && req.method === 'POST') {
        if (!allowed) return json({ error: 'Reports can only be sent from the forecast page.' }, 403, cors);
        return await submit(req, env, cors);
      }
      if (url.pathname === '/contact' && req.method === 'POST') {
        if (!allowed) return json({ error: 'Messages can only be sent from the website.' }, 403, cors);
        return await contact(req, env, cors, sha256, json);
      }
      if (url.pathname === '/admin/messages' && req.method === 'GET') return await adminMessages(req, url, env);
      if (url.pathname === '/admin' && req.method === 'GET') return adminPage(SITES);
      if (url.pathname === '/admin/remove' && req.method === 'POST') return await adminRemove(req, env, SITES);
      if (url.pathname === '/admin/history' && req.method === 'GET') return await adminHistory(req, url, env, SITES);
      if (url.pathname === '/counts' && req.method === 'GET') return await counts(env, cors);
      if (url.pathname === '/obs' && req.method === 'GET') return json(await latest(env), 200, { ...cors, 'Cache-Control': 'public, max-age=300' });
      if (url.pathname === '/') return json({ service: 'glow-reports', ok: true }, 200, cors);
      return json({ error: 'Not found' }, 404, cors);
    } catch (err) {
      console.error(err && err.stack || err);
      return json({ error: 'Something went wrong. Try again in a moment.' }, 500, cors);
    }
  },
};

async function list(url, env, cors) {
  const sq = url.searchParams.get('site');
  const site = sq == null ? DEFAULT_SITE : siteOf(sq);
  if (!site) return json({ error: 'Unknown location.' }, 400, cors);
  const q = url.searchParams.get('night');
  const cur = nightKey(Date.now(), SITES[site]);
  const night = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : cur;
  const gap = (Date.parse(cur) - Date.parse(night)) / 864e5;
  if (!(gap >= -1 && gap <= PUBLIC_DAYS)) return json({ site, night, reports: [], note: 'Only recent nights are public.' }, 200, { ...cors, 'Cache-Control': 'public, max-age=3600' });
  const { results } = await env.DB.prepare(
    'SELECT score, location, at, text, verdict, reason, notes, screened_by FROM reports WHERE site = ?1 AND night = ?2 AND removed = 0 ORDER BY at DESC LIMIT 500'
  ).bind(site, night).all();
  // Only descriptions that passed the check are sent back out.
  // Descriptions are checked again on every read, so a fix to the check also clears older reports.
  const reports = results.map((r) => {
    const sc = r.text ? stored(r) : null;
    return {
      night, score: r.score, where: r.location, at: r.at,
      text: sc && sc.verdict === 'plausible' ? r.text : '',
      hasText: !!r.text,
      screen: sc,
    };
  });
  return json({ site, night, reports }, 200, { ...cors, 'Cache-Control': 'public, max-age=20' });
}

async function submit(req, env, cors) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'Report is too long.' }, 413, cors);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ error: 'Bad request.' }, 400, cors); }

  const score = b.score, where = b.where, client = b.client;
  const site = b.site == null ? DEFAULT_SITE : siteOf(b.site);
  if (!site) return json({ error: 'Unknown location.' }, 400, cors);
  const text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim().slice(0, 280) : '';
  if (!Number.isInteger(score) || score < 0 || score > 5) return json({ error: 'Pick a rating from 0 to 5.' }, 400, cors);
  if (!WHERE.includes(where)) return json({ error: 'Pick where you were.' }, 400, cors);
  if (typeof client !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(client)) return json({ error: 'Bad request.' }, 400, cors);

  // Bot check (Cloudflare Turnstile).
  const ip = req.headers.get('CF-Connecting-IP') || '';
  if (env.TURNSTILE_SECRET) {
    if (typeof b.token !== 'string' || !b.token) return json({ error: 'Please complete the check and send again.' }, 400, cors);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: b.token, remoteip: ip }),
    }).then((r) => r.json()).catch(() => null);
    if (!v || !v.success) return json({ error: 'The spam check didn\'t pass. Reload the page and try again.' }, 403, cors);
  } else if (env.ALLOW_NO_TURNSTILE !== 'true') {
    return json({ error: 'Reports aren\'t switched on yet.' }, 503, cors);
  }

  // The night the report is for. Without one (pages loaded before this was added), it's the current night.
  const now = Date.now(), cur = nightKey(now, SITES[site]);
  const night = b.night == null ? cur : b.night;
  if (!inReach(night, cur)) return json({ error: 'Pick one of the last seven nights.' }, 400, cors);
  const was = b.was == null || b.was === night ? null : b.was; // moving a report from another night
  if (was && !inReach(was, cur)) return json({ error: 'Pick one of the last seven nights.' }, 400, cors);
  const ipHash = await sha256(`${env.HASH_SALT || env.TURNSTILE_SECRET || 'dev'}|${night}|${ip}`);

  const prev = await env.DB.prepare('SELECT at, score, text, verdict, reason, notes, screened_by FROM reports WHERE site = ?1 AND night = ?2 AND client = ?3').bind(site, night, client).first();
  if (prev && now - prev.at < RESEND_WAIT_MS) return json({ error: 'One moment, then send again.' }, 429, cors);
  if (!prev) {
    const fromIp = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE night = ?1 AND ip_hash = ?2').bind(night, ipHash).first();
    if (fromIp && fromIp.n >= MAX_CLIENTS_PER_IP) return json({ error: 'Too many reports from this connection for this night.' }, 429, cors);
    const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE night = ?1').bind(night).first();
    if (all && all.n >= MAX_PER_NIGHT) return json({ error: 'Reports are full for this night.' }, 503, cors);
  }

  // The rules always run first (they catch links and swearing for free). Other descriptions go to the AI check when it's
  // switched on, once per wording: changing only where you were reuses the last answer.
  let s = screen(text, score), by = 'rules';
  if (s && s.verdict !== 'abusive' && env.ANTHROPIC_API_KEY) {
    const a = prev && prev.screened_by === 'ai' && prev.text === text && prev.score === score
      ? { verdict: prev.verdict, reason: prev.reason, notes: parseNotes(prev.notes) }
      : await aiScreen(env, { text, score, where, site });
    if (a) { s = fixAi(a, score); by = 'ai'; }
  }
  await env.DB.prepare(
    `INSERT INTO reports (night, client, score, location, at, text, verdict, reason, ip_hash, site, notes, screened_by)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
     ON CONFLICT (site, night, client) DO UPDATE SET score = excluded.score, location = excluded.location, at = excluded.at,
       text = excluded.text, verdict = excluded.verdict, reason = excluded.reason, ip_hash = excluded.ip_hash,
       notes = excluded.notes, screened_by = excluded.screened_by`
  ).bind(night, client, score, where, now, text, s ? s.verdict : null, s ? s.reason : null, ipHash, site,
    s && s.notes && s.notes.length ? JSON.stringify(s.notes) : null, s ? by : null).run();

  // A moved report leaves its old night. One the site owner marked false stays put.
  if (was) await env.DB.prepare('DELETE FROM reports WHERE site = ?1 AND night = ?2 AND client = ?3 AND removed = 0').bind(site, was, client).run();

  const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE site = ?1 AND night = ?2 AND removed = 0').bind(site, night).first();
  return json({
    ok: true, replaced: !!prev, count: cnt ? cnt.n : null,
    report: { site, night, score, where, at: now, text: s && s.verdict === 'plausible' ? text : '', hasText: !!text, screen: s },
  }, 200, cors);
}

// The screen result for a stored report: the AI's answer when it made one, otherwise the rules, run again on every
// read so a fix to the rules also clears older reports. The rules' hard checks (links, swearing) always apply.
function stored(r) {
  const rule = screen(r.text, r.score);
  if (r.screened_by !== 'ai' || !r.verdict || (rule && rule.verdict === 'abusive')) return rule;
  return fixAi({ verdict: r.verdict, reason: r.reason || '', notes: parseNotes(r.notes) }, r.score);
}
function parseNotes(v) {
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.filter((n) => NOTES.includes(n)) : []; } catch { return []; }
}
// A "saw nothing" report can only lower the odds, so it is never thrown out for its wording (as in screen.js).
function fixAi(a, score) {
  const out = { verdict: a.verdict, reason: a.reason };
  if (score === 0 && a.verdict === 'implausible') { out.verdict = 'unclear'; }
  if (a.notes && a.notes.length) out.notes = a.notes;
  return out;
}

function inReach(night, cur) {
  if (typeof night !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(night)) return false;
  const gap = (Date.parse(cur) - Date.parse(night)) / 864e5;
  return gap >= 0 && gap <= REPORT_DAYS;
}

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
}

// Reports in the last seven nights, for the list page ("12 visitor reports this week").
async function counts(env, cors) {
  const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(
    "SELECT site, COUNT(*) AS n FROM reports WHERE night >= ?1 AND removed = 0 AND location != 'away' GROUP BY site"
  ).bind(from).all();
  const sites = Object.fromEntries(results.map((r) => [r.site, r.n]));
  const week = results.reduce((a, r) => a + r.n, 0);
  return json({ week, sites }, 200, { ...cors, 'Cache-Control': 'public, max-age=300' });
}
