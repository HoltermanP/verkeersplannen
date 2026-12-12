/** Zonnestand (azimut vanaf noord met de klok mee, en hoogte boven de horizon, in radialen). Nauwkeurigheid ruim binnen 1 graad. */
export function zonnestand(moment: Date, lat: number, lon: number): { azimut: number; hoogte: number } {
  const rad = Math.PI / 180;
  const d = moment.getTime() / 86400000 - 10957.5; // dagen sinds J2000
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const uurhoek = (gmst * 15 + lon) * rad - ra;
  const f = lat * rad;
  const hoogte = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(uurhoek));
  const azimut = Math.atan2(-Math.sin(uurhoek), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(uurhoek));
  return { azimut: (azimut + 2 * Math.PI) % (2 * Math.PI), hoogte };
}
