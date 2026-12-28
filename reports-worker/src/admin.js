// Private report history, for the site owner only.
//   GET /admin                                   -> a small page that asks for the admin key and shows the history
//   GET /admin/history?site=ID&from=&to=         -> every report for a location (or all), with the key in the
//                                                   Authorization header: "Bearer <ADMIN_KEY>"
// The key is a Worker secret (ADMIN_KEY), set from the GitHub secret of the same name. It never goes in a URL.
// Without the secret, the history is switched off.

const MAX_ROWS = 5000;

const H = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

// null when the request carries the right key, otherwise the response to send.
async function refuse(req, env) {
  const h = H;
  if (!env.ADMIN_KEY) return json({ error: 'The history is switched off until the ADMIN_KEY secret is set.' }, 503, h);
  const auth = req.headers.get('Authorization') || '';
  // The page sends the key URI-encoded, so keys with any character fit in a header.
  let given = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  try { given = decodeURIComponent(given); } catch { /* sent as is */ }
  if (!(await sameKey(tidy(given), tidy(env.ADMIN_KEY)))) {
    await new Promise((r) => setTimeout(r, 500)); // slows down guessing
    return json({ error: 'Wrong key.' }, 401, h);
  }
  return null;
}

// Contact form messages, newest first.
export async function adminMessages(req, url, env) {
  const no = await refuse(req, env); if (no) return no;
  const { results } = await env.DB.prepare('SELECT id, at, page, name, reply_to, message FROM contact ORDER BY at DESC LIMIT 1000').all();
  return json({ count: results.length, messages: results }, 200, H);
}

// Mark one report false (removed = 1) or restore it (removed = 0). It stays in the private history either way.
export async function adminRemove(req, env, sites) {
  const no = await refuse(req, env); if (no) return no;
  let b; try { b = JSON.parse(await req.text()); } catch { return json({ error: 'Bad request.' }, 400, H); }
  const { site, night, client } = b || {};
  if (!Object.hasOwn(sites, site) || !/^\d{4}-\d{2}-\d{2}$/.test(night || '') || !/^[A-Za-z0-9-]{16,64}$/.test(client || ''))
    return json({ error: 'Bad request.' }, 400, H);
  const r = await env.DB.prepare('UPDATE reports SET removed = ?4 WHERE site = ?1 AND night = ?2 AND client = ?3')
    .bind(site, night, client, b.removed ? 1 : 0).run();
  if (!r.meta || !r.meta.changes) return json({ error: 'Report not found.' }, 404, H);
  return json({ ok: true, removed: !!b.removed }, 200, H);
}

export async function adminHistory(req, url, env, sites) {
  const h = H;
  const no = await refuse(req, env); if (no) return no;
  const sq = url.searchParams.get('site') || '';
  if (sq && !Object.hasOwn(sites, sq)) return json({ error: 'Unknown location.' }, 400, h);
  const day = (v, d) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : d);
  const from = day(url.searchParams.get('from'), '2000-01-01'), to = day(url.searchParams.get('to'), '2999-12-31');
  const { results } = await env.DB.prepare(
    `SELECT r.site, r.night, r.client, r.score, r.location, r.at, r.text, r.verdict, r.reason, r.removed, o.shown AS odds_shown, o.model AS odds_model
     FROM reports r LEFT JOIN odds o ON o.site = r.site AND o.night = r.night
     WHERE (?1 = '' OR r.site = ?1) AND r.night BETWEEN ?2 AND ?3 ORDER BY r.night DESC, r.at DESC LIMIT ${MAX_ROWS}`
  ).bind(sq, from, to).all();
  return json({ site: sq || 'all', from, to, count: results.length, truncated: results.length === MAX_ROWS, reports: results }, 200, h);
}

// Keys are compared after trimming spaces and line breaks (a pasted secret often ends in one), and with
// phone "smart" quotes and dashes turned back into plain ones.
const tidy = (k) => String(k).normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').trim();

// Compares two strings without leaking how many characters match.
async function sameKey(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = a.length === b.length ? 0 : 1;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
}

export function adminPage(sites) {
  const opts = Object.keys(sites).sort().map((s) => `<option value="${s}">${s}</option>`).join('');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Report history</title>
<style>
body{font:15px/1.45 system-ui,sans-serif;background:#0b1320;color:#e9eff6;margin:0;padding:20px}
main{max-width:1100px;margin:auto}h1{font-size:22px;margin:0 0 12px}
form{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin-bottom:14px}
label{display:flex;flex-direction:column;font-size:13px;color:#93a6bb;gap:4px}
input,select,button{font:inherit;padding:7px 9px;border-radius:8px;border:1px solid #2a3b52;background:#132034;color:#e9eff6}
button{background:#2b6cb0;border-color:#2b6cb0;cursor:pointer}button.alt{background:#132034}
#msg{color:#93a6bb;margin:8px 0}table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #1e2d42;vertical-align:top}th{color:#93a6bb;font-weight:600}
td.n{text-align:right}tr.gone td{text-decoration:line-through;color:#6b7b8f}tr.gone td:last-child{text-decoration:none}button.sm{padding:3px 8px;font-size:13px;background:#132034;white-space:nowrap}.v-implausible,.v-abusive{color:#f0a0a4}.v-unclear{color:#ffc93c}
</style></head><body><main>
<h1>Report history</h1>
<form id="f">
  <label>Admin key<input id="key" type="password" autocomplete="current-password" required></label>
  <label>Location<select id="site"><option value="">All locations</option>${opts}</select></label>
  <label>From<input id="from" type="date"></label><label>To<input id="to" type="date"></label>
  <button>Show</button><button type="button" class="alt" id="csv" disabled>Download CSV</button>
</form>
<p id="msg">Enter the key to see every report. It is kept only in this tab.</p>
<p style="color:#93a6bb;font-size:13px;margin:-4px 0 10px">“Mark false” hides a report from the public pages and the forecast. It stays here, struck through, and can be restored.</p>
<h2 id="cmpH" hidden style="font-size:18px">Forecast against reports</h2><div id="cmp"></div>
<div id="out"></div>
<h1 style="margin-top:28px">Messages</h1>
<p id="mmsg">Sent with the contact form. They load with the button above.</p>
<div id="mout"></div>
</main><script>
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const LABELS=['None seen','Faint sparks','A few flashes','Clear glow','Bright','Very good'];
$('key').value=sessionStorage.getItem('glowAdminKey')||'';let rows=[];
$('f').onsubmit=async e=>{e.preventDefault();const k=$('key').value.trim();sessionStorage.setItem('glowAdminKey',k);loadMsgs(k);
  const q=new URLSearchParams({site:$('site').value,from:$('from').value,to:$('to').value});$('msg').textContent='Loading…';
  try{const r=await fetch('/admin/history?'+q,{headers:{Authorization:'Bearer '+encodeURIComponent(k)},cache:'no-store'}),j=await r.json();
    if(!r.ok){$('msg').textContent=(j.error||('Error '+r.status))+(r.status===401?' You typed '+k.length+' characters.':'');$('out').innerHTML='';rows=[];$('csv').disabled=true;return}
    rows=j.reports;$('csv').disabled=!rows.length;
    const by={};for(const x of rows)(by[x.site]||=[]).push(x.score);
    $('msg').textContent=j.count+' report'+(j.count===1?'':'s')+(j.truncated?' (first '+j.count+' only; narrow the dates)':'')+'. '+Object.entries(by).map(([s,a])=>s+': '+a.length).join(', ');
    compare();
    $('out').innerHTML=rows.length?'<table><tr><th>Night</th><th>Location</th><th>Sent</th><th class="n">Odds</th><th class="n">Score</th><th>Where</th><th>Description</th><th>Check</th><th></th></tr>'+rows.map((x,i)=>
      '<tr'+(x.removed?' class="gone"':'')+'><td>'+esc(x.night)+'</td><td>'+esc(x.site)+'</td><td>'+esc(new Date(x.at).toISOString().slice(0,16).replace('T',' '))+' UTC</td><td class="n">'+pct(x.odds_model??x.odds_shown)+'</td><td class="n">'+x.score+' <small>'+esc(LABELS[x.score])+'</small></td><td>'+esc(x.location)+'</td><td>'+esc(x.text)+'</td><td class="v-'+esc(x.verdict)+'">'+esc(x.verdict||'')+(x.reason?' <small>('+esc(x.reason)+')</small>':'')+'</td><td><button class="sm" data-i="'+i+'">'+(x.removed?'Restore':'Mark false')+'</button></td></tr>').join('')+'</table>':''}
  catch(err){$('msg').textContent='Could not reach the service.'}};
const pct=v=>v==null?'':Math.round(v*100)+'%';
// Each night at a location counts once: its middle score, 3 or more being a good display. The odds are those from
// conditions alone, before reports counted. Left out: false or flagged reports, ones from elsewhere, nights without odds.
function compare(){const by={};for(const x of rows)if(!x.removed&&x.location!=='away'&&x.verdict!=='abusive'&&x.odds_model!=null)(by[x.site+' '+x.night]||={o:x.odds_model,s:[]}).s.push(x.score);
  const ns=Object.values(by).map(n=>{const s=n.s.sort((a,b)=>a-b);return{o:n.o,good:s[(s.length-1)>>1]>=3}});
  $('cmpH').hidden=!rows.length;if(!rows.length){$('cmp').innerHTML='';return}
  if(!ns.length){$('cmp').innerHTML='<p style="color:#93a6bb">No reported night has saved odds yet.</p>';return}
  $('cmp').innerHTML='<table style="max-width:560px"><tr><th>Odds given</th><th class="n">Nights reported</th><th class="n">Average odds</th><th class="n">Good display seen</th></tr>'+[0,1,2,3,4].map(b=>{
    const a=ns.filter(n=>Math.min(4,Math.floor(n.o*5+1e-9))===b);return a.length?'<tr><td>'+b*20+' to '+(b+1)*20+'%</td><td class="n">'+a.length+'</td><td class="n">'+pct(a.reduce((s,n)=>s+n.o,0)/a.length)+'</td><td class="n">'+a.filter(n=>n.good).length+' ('+pct(a.filter(n=>n.good).length/a.length)+')</td></tr>':''}).join('')+'</table><p style="color:#93a6bb;font-size:13px">If the odds are right, the last two columns should come out close once a row has about 30 nights or more.</p>'}
async function loadMsgs(k){try{const r=await fetch('/admin/messages',{headers:{Authorization:'Bearer '+encodeURIComponent(k)},cache:'no-store'}),j=await r.json();
  if(!r.ok){$('mmsg').textContent=j.error||('Error '+r.status);$('mout').innerHTML='';return}
  $('mmsg').textContent=j.count?j.count+' message'+(j.count===1?'':'s')+'.':'No messages yet.';
  $('mout').innerHTML=j.messages.map(m=>'<div style="border:1px solid #1e2d42;border-radius:10px;padding:10px 12px;margin:8px 0"><div style="color:#93a6bb;font-size:13px">'+esc(new Date(m.at).toISOString().slice(0,16).replace('T',' '))+' UTC'+(m.page?' · from '+esc(m.page):' · from the front page')+(m.name?' · '+esc(m.name):'')+(m.reply_to?' · <a style="color:#5ce1e6" href="mailto:'+encodeURIComponent(m.reply_to).replace(/%40/g,'@')+'">'+esc(m.reply_to)+'</a>':' · no reply address')+'</div><div style="white-space:pre-wrap;margin-top:4px">'+esc(m.message)+'</div></div>').join('')}
  catch(err){$('mmsg').textContent='Could not load messages.'}}
$('out').onclick=async e=>{const btn=e.target.closest('button[data-i]');if(!btn)return;const x=rows[+btn.dataset.i],k=$('key').value.trim();
  btn.disabled=true;try{const r=await fetch('/admin/remove',{method:'POST',headers:{Authorization:'Bearer '+encodeURIComponent(k),'Content-Type':'application/json'},
    body:JSON.stringify({site:x.site,night:x.night,client:x.client,removed:!x.removed})}),j=await r.json();
    if(!r.ok){btn.disabled=false;$('msg').textContent=j.error||('Error '+r.status);return}
    x.removed=j.removed?1:0;compare();btn.closest('tr').classList.toggle('gone',!!x.removed);btn.textContent=x.removed?'Restore':'Mark false';btn.disabled=false}
  catch(err){btn.disabled=false}};
$('csv').onclick=()=>{const cols=['site','night','at_utc','odds_before_reports','odds_shown','score','location','text','verdict','reason','marked_false'],q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const csv=[cols.join(',')].concat(rows.map(x=>[x.site,x.night,new Date(x.at).toISOString(),x.odds_model,x.odds_shown,x.score,x.location,x.text,x.verdict,x.reason,x.removed?'yes':''].map(q).join(','))).join('\\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='glow-reports-'+($('site').value||'all')+'.csv';a.click()};
</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
    'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'" } });
}
