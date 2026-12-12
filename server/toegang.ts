// De app is voor eigen gebruik op deze computer. Alleen de intakelink voor de klant mag van buiten komen;
// al het andere (projecten, klanten, facturen, tarieven, profielen, tracéplannen) is alleen vanaf deze computer bereikbaar.

const LOKAAL_IP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOKALE_HOST = new Set(['localhost', '127.0.0.1', '[::1]']);
// Een tunnel of proxy levert het verzoek lokaal af; deze kopregels verraden dat het van buiten komt.
const DOORGESTUURD = ['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'x-real-ip', 'cf-connecting-ip'];

export interface Verzoek { ip: string; headers: Record<string, string | string[] | undefined> }

/** Komt het verzoek van buiten deze computer (ander IP, via een tunnel of proxy, of onder een andere hostnaam)? */
export function isExtern(v: Verzoek): boolean {
  if (!LOKAAL_IP.has(v.ip)) return true;
  if (DOORGESTUURD.some((h) => v.headers[h])) return true;
  const host = String(v.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
  return !LOKALE_HOST.has(host);
}

/** Wat van buiten bereikbaar mag zijn: de webapp zelf (statische bestanden) en de intake via een link. */
export const isPubliek = (url: string) => !url.startsWith('/api/') || url.startsWith('/api/intake/');
