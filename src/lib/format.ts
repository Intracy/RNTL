export const eur = (c: number | null | undefined, digits = 2) => c == null ? "–" : (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: c % 100 === 0 && digits === 0 ? 0 : 2, maximumFractionDigits: 2 });
/** Glatte Beträge ohne Nachkommastellen, sonst mit zwei. */
export const eur0 = (c: number | null | undefined) => eur(c, 0);
/** Gerundet auf ganze Euro, für Auswertungen. */
export const eurR = (c: number) => eur0(Math.round(c / 100) * 100);
/** „1.234,50“, „1234.5“ oder „1.234“ in Cent. */
export function parseEur(s: unknown): number | null {
  if (s == null) return null;
  let t = String(s).replace(/[€\s\u00a0]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
export const centsInput = (c: number | null | undefined) => c == null ? "" : (c / 100).toLocaleString("de-DE", { minimumFractionDigits: c % 100 ? 2 : 0, useGrouping: false });

const TZ = "Europe/Berlin";
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ });
export const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const addMonths = (d: string, n: number) => {
  const [y, m, t] = d.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(t, last)); return x.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const f = (d: string | Date | null | undefined, o: Intl.DateTimeFormatOptions, tz = "UTC") => d == null ? "–" : (typeof d === "string" && d.length === 10 ? new Date(d + "T12:00:00Z") : new Date(d)).toLocaleDateString("de-DE", { timeZone: typeof d === "string" && d.length === 10 ? "UTC" : TZ, ...o });
export const dLong = (d: string | Date | null | undefined) => f(d, { day: "numeric", month: "long", year: "numeric" });
export const dMid = (d: string | Date | null | undefined) => f(d, { day: "numeric", month: "short", year: "numeric" });
export const dShort = (d: string | Date | null | undefined) => f(d, { day: "numeric", month: "short" });
export const dNum = (d: string | Date | null | undefined) => f(d, { day: "2-digit", month: "2-digit", year: "numeric" });
export const dTime = (d: Date | string) => new Date(d).toLocaleString("de-DE", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function range(a: string, b: string, year = false) {
  if (a === b) return year ? dLong(a) : f(a, { day: "numeric", month: "long" });
  const sameMonth = a.slice(0, 7) === b.slice(0, 7);
  const end = f(b, { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) });
  return sameMonth ? `${Number(a.slice(8))}. bis ${end}` : `${f(a, { day: "numeric", month: "long", ...(year && a.slice(0, 4) !== b.slice(0, 4) ? { year: "numeric" } : {}) })} bis ${end}`;
}
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
