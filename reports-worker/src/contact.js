// Contact form.
//   POST /contact  {message, name?, replyTo?, page?, token}  -> saved for the site owner to read on /admin
// Same bot check as reports (Cloudflare Turnstile), and a limit of 3 messages a day per connection.

const MAX_MSG = 2000, PER_DAY = 3, ALL_PER_DAY = 200;

export async function contact(req, env, cors, sha256, json) {
  const raw = await req.text();
  if (raw.length > 6000) return json({ error: 'Message is too long.' }, 413, cors);
  let b; try { b = JSON.parse(raw); } catch { return json({ error: 'Bad request.' }, 400, cors); }
  const clean = (v, n) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, n) : '');
  const message = clean(b.message, MAX_MSG), name = clean(b.name, 100).replace(/\s+/g, ' '), replyTo = clean(b.replyTo, 200).replace(/\s+/g, '');
  const page = typeof b.page === 'string' && /^[a-z0-9-]{0,64}$/.test(b.page) ? b.page : '';
  if (message.length < 5) return json({ error: 'Please write a message.' }, 400, cors);
  if (replyTo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo)) return json({ error: 'That email address doesn\'t look right.' }, 400, cors);

  const ip = req.headers.get('CF-Connecting-IP') || '';
  if (env.TURNSTILE_SECRET) {
    if (typeof b.token !== 'string' || !b.token) return json({ error: 'Please complete the check and send again.' }, 400, cors);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: b.token, remoteip: ip }),
    }).then((r) => r.json()).catch(() => null);
    if (!v || !v.success) return json({ error: 'The spam check didn\'t pass. Reload the page and try again.' }, 403, cors);
  } else if (env.ALLOW_NO_TURNSTILE !== 'true') {
    return json({ error: 'The contact form isn\'t switched on yet.' }, 503, cors);
  }
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
  const ipHash = await sha256(`${env.HASH_SALT || env.TURNSTILE_SECRET || 'dev'}|contact|${day}|${ip}`);
  const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM contact WHERE ip_hash = ?1').bind(ipHash).first();
  if (mine && mine.n >= PER_DAY) return json({ error: 'You\'ve sent a few messages today already. Please try again tomorrow.' }, 429, cors);
  const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM contact WHERE at > ?1').bind(now - 864e5).first();
  if (all && all.n >= ALL_PER_DAY) return json({ error: 'The contact form is busy. Please try again tomorrow.' }, 503, cors);
  await env.DB.prepare('INSERT INTO contact (at, page, name, reply_to, message, ip_hash) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(now, page, name, replyTo, message, ipHash).run();
  return json({ ok: true }, 200, cors);
}
