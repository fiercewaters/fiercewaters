const TZ = 'America/Vancouver';

// The evening a moment belongs to: before noon local time counts as the night before.
export function nightKey(t) {
  const p = localParts(t);
  return p.h >= 12 ? p.date : localParts(t - 13 * 3600e3).date;
}
function localParts(t) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const o = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { date: `${o.year}-${o.month}-${o.day}`, h: +o.hour };
}
