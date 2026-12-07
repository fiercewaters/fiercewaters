const DEFAULT_TZ = 'America/Vancouver';

// The evening a moment belongs to: before noon local time counts as the night before.
export function nightKey(t, tz = DEFAULT_TZ) {
  const p = localParts(t, tz);
  return p.h >= 12 ? p.date : localParts(t - 13 * 3600e3, tz).date;
}
function localParts(t, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const o = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { date: `${o.year}-${o.month}-${o.day}`, h: +o.hour };
}
