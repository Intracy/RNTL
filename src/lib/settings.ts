import { cache } from "react";
import { db, settings, type Q } from "@/db";
import { DEFAULT_SCALE, type Scale } from "./pricing";

export type Settings = {
  company: string; owner: string; address: string; email: string; phone: string; vatId: string; iban: string;
  vatRate: number; offerDays: number; holdHours: number; scale: Scale; offerIntro: string; offerFooter: string;
  shopOpen: boolean; shopTitle: string; terms: string; imprint: string; privacy: string;
  require2fa: boolean; publicUrl: string; sound: boolean; moments: boolean; onlinePayment: boolean; calendarToken: string;
  sevdeskTaxRule: string; labelDefault: string;
};
export const DEFAULTS: Settings = {
  company: "Meine Medientechnik", owner: "", address: "", email: "", phone: "", vatId: "", iban: "",
  vatRate: 19, offerDays: 14, holdHours: 48, scale: DEFAULT_SCALE,
  offerIntro: "vielen Dank für die Anfrage. Gern biete ich die folgende Technik und Leistung an.",
  offerFooter: "Mit der Annahme wird die Technik verbindlich reserviert.",
  shopOpen: true, shopTitle: "Kamera, Ton und Licht für deinen Dreh mieten",
  terms: "Hier stehen deine Mietbedingungen. Trage sie unter Einstellungen ein und lass sie vorher rechtlich prüfen.",
  imprint: "Hier steht dein Impressum. Trage es unter Einstellungen ein.",
  privacy: "Hier steht deine Datenschutzerklärung. Trage sie unter Einstellungen ein.",
  require2fa: false, publicUrl: "", sound: false, moments: true, onlinePayment: false, calendarToken: "", sevdeskTaxRule: "1", labelDefault: "40x20",
};
export async function loadSettings(q: Q = db): Promise<Settings> {
  const rows = await q.select().from(settings);
  return { ...DEFAULTS, ...Object.fromEntries(rows.filter((r) => r.key in DEFAULTS).map((r) => [r.key, r.value])) } as Settings;
}
export const getSettings = cache(() => loadSettings());
export async function saveSettings(patch: Partial<Settings>, q: Q = db) {
  for (const [key, value] of Object.entries(patch)) if (value !== undefined) await q.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}
export const baseUrl = (s?: Pick<Settings, "publicUrl">) => (s?.publicUrl || process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
/** Adresse im QR-Code. Großgeschrieben, damit der Code möglichst grob und gut lesbar wird. */
export const qrUrl = (code: string, base: string) => `${base}/${code}`.toUpperCase();
