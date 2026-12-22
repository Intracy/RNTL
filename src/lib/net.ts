import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const priv4 = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/;
export const isPrivateIp = (ip: string) => {
  const v4 = ip.replace(/^::ffff:/i, "");
  return isIP(v4) === 4 ? priv4.test(v4) : /^(::1?$|f[cd]|fe[89ab])/i.test(ip);
};
/** Verhindert, dass hinterlegte Adressen ins eigene Netz zeigen. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Nur Webadressen sind erlaubt.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!ips.length || ips.some(isPrivateIp)) throw new Error("Diese Adresse liegt im eigenen Netz und wird nicht abgerufen.");
  return u;
}
export async function safeFetch(raw: string): Promise<string> {
  let url = raw;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicUrl(url);
    const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "User-Agent": "Standby Firmware-Tracker", Accept: "text/html", "Accept-Language": "en" } });
    const to = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && to) { url = new URL(to, url).href; continue; }
    if (!r.ok) throw new Error(`Die Seite antwortet mit Fehler ${r.status}.`);
    return (await r.text()).slice(0, 3_000_000);
  }
  throw new Error("Zu viele Weiterleitungen.");
}
