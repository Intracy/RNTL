import { eq, sql } from "drizzle-orm";
import { db, models } from "@/db";
import { sha256 } from "./ids";
import { safeFetch } from "./net";

/** Lesemodule je Hersteller. Jedes Modul bekommt den Seitentext und sucht Version und Datum. */
export type Found = { version: string; date: string | null };
export type Module = { label: string; hint: string; defaultUrl?: string; find: (text: string, name: string) => Found | null };

export const pageText = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, "\n").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
export function isoDate(s: string | undefined): string | null {
  if (!s) return null;
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
  m = s.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/); if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`;
  m = s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/); if (m) { const [a, b] = [m[1], m[2]].map(Number); const [d, mo] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b]; return `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
  return null;
}
export const compareVersions = (a: string, b: string) => {
  const p = (s: string) => s.replace(/^v/i, "").split(/[.\-_]/).map((x) => parseInt(x, 10) || 0), [x, y] = [p(a), p(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};
export const MODULES: Record<string, Module> = {
  sony: {
    label: "Sony", hint: "Adresse der Downloadseite deines Modells auf sony.de oder sony.co.uk",
    find: (t) => { const m = t.match(/(?:Firmware|System[- ]?Software|Systemsoftware)[^\n]{0,80}?Ver(?:sion|\.)?\s*\.?\s*(\d+(?:\.\d+)+)([\s\S]{0,160})/i); return m ? { version: m[1], date: isoDate(m[2]) } : null; },
  },
  blackmagic: {
    label: "Blackmagic Design", hint: "Im Feld „Name des Updates“ steht die Produktreihe, zum Beispiel ATEM Switchers oder Blackmagic Camera", defaultUrl: "https://www.blackmagicdesign.com/support/partial/downloads",
    find: (t, name) => {
      const re = new RegExp(`${esc(name)}\\s+(\\d+(?:\\.\\d+)+)(?![^\\n]*(?:SDK|Beta))`, "i"), lines = t.split("\n");
      for (let i = 0; i < lines.length; i++) { const m = lines[i].match(re); if (m) return { version: m[1], date: isoDate(lines.slice(i, i + 4).find((l) => /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(l.trim()))) }; }
      return null;
    },
  },
  dji: {
    label: "DJI", hint: "Adresse der Downloadseite, zum Beispiel dji.com/de/mic-2/downloads",
    find: (t) => { const m = t.match(/Firmware\s+v?(\d+(?:\.\d+){1,3})([\s\S]{0,120})/i); return m ? { version: m[1], date: isoDate(m[2]) } : null; },
  },
  seite: { label: "Andere, nur auf Änderung prüfen", hint: "Standby meldet, wenn sich die Seite ändert. Die Version trägst du selbst ein.", find: () => null },
};
export const guessModule = (m: string) => (/sony/i.test(m) ? "sony" : /blackmagic|^bmd/i.test(m) ? "blackmagic" : /dji/i.test(m) ? "dji" : "seite");

type ModelRow = typeof models.$inferSelect;
/** Prüft ein Modell. Findet das Modul nichts, steht dort „Prüfung fehlgeschlagen“ statt still „aktuell“. */
export async function checkFirmware(m: ModelRow, fetcher: (url: string) => Promise<string> = safeFetch): Promise<Partial<ModelRow>> {
  const key = m.firmwareModule || guessModule(m.manufacturer), mod = MODULES[key] ?? MODULES.seite, url = m.firmwareUrl || mod.defaultUrl;
  const now = { firmwareCheckedAt: new Date() };
  if (!url) return { ...now, firmwareState: "fehler", firmwareError: "Es ist keine Adresse hinterlegt." };
  try {
    const text = pageText(await fetcher(url));
    if (key === "seite") { const h = sha256(text); return { ...now, firmwareHash: h, firmwareError: null, firmwareState: m.firmwareHash && m.firmwareHash !== h ? "geaendert" : "ok" }; }
    const f = mod.find(text, m.firmwareName || m.name);
    if (!f) return { ...now, firmwareState: "fehler", firmwareError: "Auf der Seite wurde keine Version gefunden. Vielleicht wurde sie umgebaut." };
    return { ...now, firmwareState: "ok", firmwareError: null, firmwareLatest: f.version, firmwareDate: f.date ?? m.firmwareDate, firmwareNotesUrl: url };
  } catch (e) { return { ...now, firmwareState: "fehler", firmwareError: e instanceof Error ? e.message.slice(0, 200) : "Nicht erreichbar" }; }
}
export async function checkAllFirmware() {
  const rows = await db.select().from(models).where(sql`${models.firmwareUrl} is not null or ${models.firmwareModule} = 'blackmagic'`);
  for (const m of rows) { await db.update(models).set(await checkFirmware(m)).where(eq(models.id, m.id)); await new Promise((r) => setTimeout(r, 1500)); }
  return rows.length;
}
export type FirmwareView = { key: "keine" | "aktuell" | "update" | "fehler" | "geaendert" | "offen"; text: string };
export function firmwareView(m: Pick<ModelRow, "firmwareLatest" | "firmwareState" | "firmwareUrl" | "firmwareModule">, installed: string | null): FirmwareView {
  if (!m.firmwareUrl && !m.firmwareModule && !m.firmwareLatest) return { key: "keine", text: "Keine" };
  if (m.firmwareState === "fehler") return { key: "fehler", text: "Prüfung fehlgeschlagen" };
  if (m.firmwareState === "geaendert") return { key: "geaendert", text: "Seite geändert" };
  if (!m.firmwareLatest) return { key: "offen", text: "Noch nicht geprüft" };
  if (!installed) return { key: "offen", text: `${m.firmwareLatest}, installierte fehlt` };
  return compareVersions(m.firmwareLatest, installed) > 0 ? { key: "update", text: `${m.firmwareLatest} verfügbar` } : { key: "aktuell", text: "Aktuell" };
}
