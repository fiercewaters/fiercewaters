(function(){
const S=JSON.parse(document.getElementById('sites').textContent);
// If the pins span more than half the globe, draw eastern ones west of the date line so the map centres on the Pacific.
{const l=S.map(x=>x.lng);if(Math.max(...l)-Math.min(...l)>180)for(const x of S)if(x.lng>0)x.lng-=360}
const touch=matchMedia('(hover: none), (pointer: coarse)').matches;
// Remember the last touch, since some phones (iPhone Safari) report a tap's click as if it came from a mouse.
let lastTouch=0;for(const ev of['touchstart','pointerdown'])addEventListener(ev,e=>{if(ev==='touchstart'||e.pointerType==='touch'||e.pointerType==='pen')lastTouch=Date.now()},{capture:true,passive:true});
if(touch){const h=document.querySelector('.maphint');if(h)h.textContent='Tap a pin for tonight\u2019s odds and a link to that forecast. Every location is also listed below, by region.'}
const zone=p=>p==null?'#93a6bb':p<.2?'#f0474f':p<.5?'#ffc93c':'#2ee08a';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const odds={},marks={};
const label=id=>{const o=odds[id];return !o?'Working out tonight\u2019s odds\u2026':o.seen?'Good glow seen tonight':`Good display tonight: ${Math.round(o.p*100)}%`};
const tip=x=>`<b>${esc(x.name)}</b><br><span style="color:#93a6bb">${esc(x.region)}</span><br>${label(x.id)}`;
function paint(id){const x=S.find(s=>s.id===id),m=marks[id];
  if(m){m.setStyle({fillColor:zone(odds[id]&&(odds[id].seen?1:odds[id].p))});m.setTooltipContent&&m.getTooltip()&&m.setTooltipContent(tip(x));m.getPopup()&&m.setPopupContent(tip(x)+`<br><a class="go" href="${x.id}/">Open the forecast \u203a</a>`)}
  for(const el of document.querySelectorAll(`.odds[data-id="${id}"]`))if(odds[id]){el.textContent=odds[id].seen?'\u00b7 good glow seen':`\u00b7 tonight ${Math.round(odds[id].p*100)}%`;el.style.color=zone(odds[id].seen?1:odds[id].p)}
  best();reSpread()}
let reSpread=()=>{};
const val=id=>odds[id]?(odds[id].seen?1:odds[id].p):null;
// "Best tonight": the five locations most likely to glow, and the best odds in each region group.
function best(){const known=S.filter(x=>val(x.id)!=null),el=document.getElementById('besttonight');
  for(const g of document.querySelectorAll('details.group')){const v=[...g.querySelectorAll('.odds')].map(o=>val(o.dataset.id)).filter(x=>x!=null),b=g.querySelector('.gbest');
    if(b&&v.length){const m=Math.max(...v);b.textContent=`best tonight ${Math.round(m*100)}%`;b.style.color=zone(m)}}
  if(!el||!known.length)return;el.hidden=false;
  el.querySelector('ol').innerHTML=known.sort((a,b)=>val(b.id)-val(a.id)).slice(0,5).map(x=>`<li><a href="${x.id}/"><b>${esc(x.name)}</b><span>${esc(x.region)}</span><i style="color:${zone(val(x.id))}">${odds[x.id].seen?'good glow seen':Math.round(val(x.id)*100)+'%'}</i></a></li>`).join('')+(known.length<S.length?`<li class="more">Still working out ${S.length-known.length} more…</li>`:'')}
// "Where to go this month": the five best locations over the next 30 nights.
function bestMonth(){const el=document.getElementById('bestmonth'),k=S.filter(x=>month[x.id]!=null);if(!el||k.length<3)return;el.hidden=false;
  el.querySelector('ol').innerHTML=k.sort((a,b)=>month[b.id]-month[a.id]).slice(0,5).map(x=>`<li><a href="${x.id}/outlook.html"><b>${esc(x.name)}</b><span>${esc(x.region)}</span><i style="color:${zone(month[x.id])}">${Math.round(month[x.id]*100)}%</i></a></li>`).join('')}
// How many visitor reports came in this week, across every location.
{const sec=document.getElementById('besttonight'),api=sec&&sec.dataset.api;
  if(api)fetch(api+'/counts').then(r=>r.ok?r.json():null).then(j=>{if(j&&j.week>0)document.getElementById('repcount').textContent=` ${j.week} visitor report${j.week===1?'':'s'} this week.`}).catch(()=>{})}
if(window.L){
  const map=window.glowMap=L.map('map',{worldCopyJump:true,scrollWheelZoom:false,attributionControl:true});
  // OpenStreetMap's own tiles (no key needed), darkened with a CSS filter to match the page.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:12,className:'darktiles',
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  for(const x of S){const m=L.circleMarker([x.lat,x.lng],{radius:9,color:'#e9eff6',weight:2,fillColor:zone(null),fillOpacity:.95});
    // Mouse: hover shows the tooltip, click opens the page. Touch: a tap opens a popup with a link.
    m.bindTooltip(tip(x),{className:'glowtip',direction:'top',offset:[0,-10]});
    m.bindPopup(tip(x)+`<br><a class="go" href="${x.id}/">Open the forecast \u203a</a>`,{className:'glowpop',closeButton:true,autoPanPadding:[20,20]});
    m.off('click',m._openPopup,m);
    m.on('click',e=>{const pt=e.originalEvent&&e.originalEvent.pointerType;if(pt==='touch'||pt==='pen'||touch||Date.now()-lastTouch<1500){m.closeTooltip();m.openPopup()}else location.href=x.id+'/'});
    m.addTo(map);marks[x.id]=m}
  // Pins closer than about 18 px (the three Puerto Rico bays when zoomed out) are fanned out in a small ring.
  // Each pin is drawn on a copy of the world that is in view, so pins stay put when the map wraps past the date line.
  const near=lng=>{const bd=map.getBounds();if(bd.getWest()<=lng&&lng<=bd.getEast())return lng;for(const k of[360,-360,720,-720])if(bd.getWest()<=lng+k&&lng+k<=bd.getEast())return lng+k;return lng};
  // Pins that would overlap are grouped (pins within 22 px of each other, chained). Two or three are fanned out in a
  // small ring. Four or more become one numbered bubble, coloured by the best odds in it; clicking it zooms in.
  const clusters=L.layerGroup().addTo(map),small=innerWidth<600;
  function spread(){const pts=S.map(x=>({x,ll:L.latLng(x.lat,near(x.lng))})).map(o=>(o.pt=map.latLngToContainerPoint(o.ll),o)),used=new Set(),R=small?26:22;
    clusters.clearLayers();
    for(const a of pts){if(used.has(a.x.id))continue;const g=[a];used.add(a.x.id);
      for(let k=0;k<g.length;k++)for(const b of pts)if(!used.has(b.x.id)&&b.pt.distanceTo(g[k].pt)<R){used.add(b.x.id);g.push(b)}
      const show=b=>{const m=marks[b.x.id];if(!map.hasLayer(m))m.addTo(map)};
      if(g.length===1){show(a);marks[a.x.id].setLatLng(a.ll);continue}
      const c=g.reduce((s,b)=>s.add(b.pt),L.point(0,0)).divideBy(g.length);
      if(g.length<=3||map.getZoom()>=map.getMaxZoom()){const rr=Math.max(13,g.length*3.4);
        g.forEach((b,i)=>{show(b);const t=2*Math.PI*i/g.length-Math.PI/2;marks[b.x.id].setLatLng(map.containerPointToLatLng(c.add(L.point(rr*Math.cos(t),rr*Math.sin(t)))))});continue}
      g.forEach(b=>{const m=marks[b.x.id];m.closePopup();m.closeTooltip();map.removeLayer(m)});
      const vs=g.map(b=>val(b.x.id)).filter(v=>v!=null),top=vs.length?Math.max(...vs):null;
      const cm=L.marker(map.containerPointToLatLng(c),{icon:L.divIcon({className:'',html:`<div class="clu" style="background:${zone(top)}">${g.length}</div>`,iconSize:[34,34],iconAnchor:[17,17]}),keyboard:true,title:''});
      cm.bindTooltip(`<b>${g.length} locations</b><br>${g.map(b=>esc(b.x.name)).slice(0,6).join('<br>')}${g.length>6?'<br>\u2026':''}${top!=null?`<br>Best tonight: ${Math.round(top*100)}%`:''}<br><span style="color:#93a6bb">${touch?'Tap':'Click'} to zoom in</span>`,{className:'glowtip',direction:'top',offset:[0,-16]});
      cm.on('click',()=>{cm.closeTooltip();map.fitBounds(L.latLngBounds(g.map(b=>b.ll)).pad(.4),{maxZoom:Math.max(map.getZoom()+2,6)})});
      cm.addTo(clusters)}}
  reSpread=spread;
  map.fitBounds(L.latLngBounds(S.map(x=>[x.lat,x.lng])).pad(.15),{maxZoom:6});spread();map.on('zoomend moveend',spread);
  map.on('focus',()=>map.scrollWheelZoom.enable());map.on('blur',()=>map.scrollWheelZoom.disable());
}
addEventListener('message',e=>{if(e.origin!==location.origin||!e.data||typeof e.data.glow!=='string')return;const d=e.data;
  if(!S.some(s=>s.id===d.glow)||typeof d.p!=='number')return;
  if(typeof d.m==='number'&&d.wx!=='loading'){month[d.glow]=d.m;bestMonth()}
  if(!((d.wx==='loading'||d.rep===false)&&fromFile[d.glow])){odds[d.glow]={p:d.p,seen:!!d.seen,wx:d.wx};paint(d.glow)}
  if(d.wx!=='loading'&&d.rep!==false){final[d.glow]={...odds[d.glow],m:month[d.glow],d:d.d,c:d.c};if(frames[d.glow])done(d.glow)}}); // wait for weather and visitor reports
// Odds are worked out every hour and saved in odds.json, so they normally show at once with no work here.
// Only a location missing from the file, or whose evening has moved on since the file was made (5 AM there),
// is worked out here in the browser. A file more than 3 hours old is ignored and every location is worked out.
// ?live skips the file.
const final=window.glowOdds={},fromFile={},month={};
const frames={},queue=S.map(s=>s.id);let running=0;
const tonight=x=>{const f=new Intl.DateTimeFormat('en-CA',{timeZone:x.tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date()),g=t=>f.find(q=>q.type===t).value;
  const day=`${g('year')}-${g('month')}-${g('day')}`;if(+g('hour')>=(x.cut||5))return day;const d=new Date(day+'T12:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)};
function done(id){const f=frames[id];if(!f)return;clearTimeout(f.t);f.el.remove();delete frames[id];running--;next()}
function next(){if(!queue.length&&!running)window.glowDone=true;while(running<2&&queue.length){const id=queue.shift(),el=document.createElement('iframe');
  el.src=id+'/?embed=1';el.title='';el.tabIndex=-1;el.setAttribute('aria-hidden','true');el.style.cssText='position:absolute;width:1px;height:1px;left:-9999px;border:0';
  frames[id]={el,t:setTimeout(()=>done(id),20000)};running++;document.body.appendChild(el)}}
const LIVE=new URLSearchParams(location.search).has('live');
(LIVE?Promise.reject():Promise.race([fetch('odds.json?h='+Math.floor(Date.now()/36e5),{cache:'no-cache'}).then(r=>r.ok?r.json():Promise.reject()),new Promise((_,no)=>setTimeout(no,2500))]))
  .then(j=>{if(!j||!j.sites)return;const age=Date.now()-Date.parse(j.generated);
    if(age<48*36e5){for(const[id,o]of Object.entries(j.sites))if(typeof o.m==='number'&&month[id]==null)month[id]=o.m;bestMonth()}
    if(age>3*36e5)return;
    for(const[id,o]of Object.entries(j.sites)){const x=S.find(s=>s.id===id);if(!x||typeof o.p!=='number')continue;
      let cur=true;try{cur=!o.d||!x.tz||o.d===tonight(x)}catch(e){}
      if(!cur)continue;odds[id]={p:o.p,seen:!!o.seen};fromFile[id]=1;final[id]={...odds[id],m:o.m,d:o.d,c:o.c};paint(id);const i=queue.indexOf(id);if(i>=0)queue.splice(i,1)}
    })
  .catch(()=>{}).finally(()=>{const go=()=>next();document.readyState==='complete'?setTimeout(go,300):addEventListener('load',()=>setTimeout(go,300),{once:true})});
})();
