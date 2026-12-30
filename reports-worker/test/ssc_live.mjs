// Live check of the SalishSeaCast cells the report service reads (run by the deploy workflow; needs network).
const cells = { 'Brentwood Bay': '[0][337][202]', 'Port Gamble': '[0][133][243]' };
for (const [name, cell] of Object.entries(cells)) {
  const t0 = Date.now();
  const r = await fetch(`https://salishsea.eos.ubc.ca/erddap/griddap/ubcSSg3DPhysicsFields1hV21-11.csv?temperature[(last)]${cell}`, { headers: { 'User-Agent': 'glow-forecast (oceanglow.net)' } });
  const lines = (await r.text()).trim().split('\n');
  console.log(`${name}: HTTP ${r.status} in ${Date.now() - t0} ms: ${lines[2] || lines[0]}`);
}
