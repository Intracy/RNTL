import { z } from "zod";
import { parseEur } from "./format";
/** Bausteine zum Lesen von Formularen. Leere Felder werden zu null. */
export const uid = z.uuid("Ungültige Auswahl.");
export const optUid = z.preprocess((v) => v || null, z.uuid().nullable());
export const str = (what: string, max = 200) => z.string({ error: `${what} fehlt.` }).trim().min(1, `${what} fehlt.`).max(max, `${what} ist zu lang.`);
export const opt = z.preprocess((v) => (typeof v === "string" ? v.trim().slice(0, 8000) || null : null), z.string().nullable());
export const txt = z.preprocess((v) => (typeof v === "string" ? v.trim().slice(0, 40000) : ""), z.string());
export const int = z.preprocess((v) => { const s = String(v ?? "").replace(",", ".").trim(); return s === "" ? null : Math.round(Number(s)); }, z.number({ error: "Hier fehlt eine Zahl." }).min(0, "Die Zahl darf nicht negativ sein.").max(1e9).nullable());
export const num = z.preprocess((v) => { const s = String(v ?? "").replace(",", ".").trim(); return s === "" ? null : Number(s); }, z.number({ error: "Hier fehlt eine Zahl." }).min(0).max(1e9).nullable());
export const money = z.preprocess((v) => (String(v ?? "").trim() === "" ? null : parseEur(v) ?? NaN), z.number({ error: "Der Betrag ist nicht lesbar. Schreibe zum Beispiel 1.250,00." }).int().max(2e9, "Der Betrag ist zu groß.").nullable());
export const day = z.preprocess((v) => v || null, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Das Datum ist nicht lesbar.").nullable());
export const reqDay = (what: string) => z.string({ error: `${what} fehlt.` }).regex(/^\d{4}-\d{2}-\d{2}$/, `${what} fehlt.`);
export const bool = z.preprocess((v) => v === "on" || v === "true" || v === "1", z.boolean());
export const url = z.preprocess((v) => (typeof v === "string" && v.trim() ? (/^https?:\/\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`) : null), z.url({ protocol: /^https?$/, error: "Die Adresse ist nicht lesbar." }).nullable());
export { z };
