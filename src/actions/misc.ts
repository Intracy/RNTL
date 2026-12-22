"use server";
import { and, eq, isNull } from "drizzle-orm";
import { apiTokens, contacts, db, outbox, timeEntries, vehicles, webhooks } from "@/db";
import { act, ok, read } from "@/lib/action";
import { secret, sha256 } from "@/lib/ids";
import { EVENTS, logChange } from "@/lib/log";
import { mailReady, sendMail } from "@/lib/mailer";
import { assertPublicUrl } from "@/lib/net";
import { need } from "@/lib/session";
import { saveSettings, type Settings } from "@/lib/settings";
import { testSevdesk } from "@/lib/sevdesk";
import { bool, day, int, opt, optUid, str, txt, uid, url, z } from "@/lib/zod";

export const saveContact = act(async (fd) => {
  const me = await need("kontakte"), id = String(fd.get("id") || ""), d = read(z.object({ type: z.enum(["firma", "agentur", "freelancer", "lieferant"]), name: str("Der Name"), person: txt, email: txt, phone: txt, address: txt, vatId: opt, discountPct: int, depositPct: int, notes: txt }), fd);
  if (d.email && !z.email().safeParse(d.email).success) throw new Error("Die E-Mail-Adresse ist nicht lesbar."); if ((d.discountPct ?? 0) > 100 || (d.depositPct ?? 0) > 100) throw new Error("Mehr als 100 Prozent gehen nicht.");
  const v = { ...d, discountPct: d.discountPct ?? 0, depositPct: d.depositPct ?? 100 };
  const [c] = id ? await db.update(contacts).set(v).where(eq(contacts.id, uid.parse(id))).returning() : await db.insert(contacts).values(v).returning(); await logChange(db, me, "kontakt", c.id, id ? "geändert" : "angelegt"); return ok("Gespeichert.", `/connect?k=${c.id}`);
});
export const deleteContact = act(async (fd) => { const me = await need("kontakte"), id = uid.parse(fd.get("id")); await db.delete(contacts).where(eq(contacts.id, id)); await logChange(db, me, "kontakt", id, "gelöscht"); return ok("Gelöscht.", "/connect"); });

const bools = ["shopOpen", "require2fa", "sound", "moments", "onlinePayment"] as const, texts = ["company", "owner", "address", "email", "phone", "vatId", "iban", "offerIntro", "offerFooter", "shopTitle", "terms", "imprint", "privacy", "sevdeskTaxRule"] as const;
export const saveSettingsAction = act(async (fd) => {
  const me = await need("einstellungen"), p: Partial<Settings> = {}, part = String(fd.get("part"));
  for (const k of texts) if (fd.has(k)) p[k] = txt.parse(fd.get(k));
  for (const k of bools) if (fd.has(`has:${k}`)) p[k] = fd.get(k) === "on";
  for (const [k, max] of [["vatRate", 100], ["offerDays", 365], ["holdHours", 720]] as const) if (fd.has(k)) { const n = int.parse(fd.get(k)); if (n == null || n > max) throw new Error("Eine Zahl fehlt oder ist zu groß."); p[k] = n; }
  if (fd.has("publicUrl")) p.publicUrl = url.parse(fd.get("publicUrl"))?.replace(/\/+$/, "") ?? "";
  if (fd.has("factors")) { const f = String(fd.get("factors")).split(/[;\s]+/).filter(Boolean).map((x) => Number(x.replace(",", "."))), extra = Number(String(fd.get("extra") || "0").replace(",", ".")); if (!f.length || [...f, extra].some((n) => !Number.isFinite(n) || n < 0)) throw new Error("Die Staffel ist nicht lesbar. Schreibe zum Beispiel 1; 1,8; 2,5."); p.scale = { factors: f, extra }; }
  if (p.require2fa && !me.twoFactorEnabled) throw new Error("Richte zuerst für dein eigenes Konto die Zwei-Faktor-Anmeldung ein.");
  await saveSettings(p); await logChange(db, me, "einstellung", part, "geändert"); return ok("Gespeichert.");
});
export const newCalendarToken = act(async () => { await need("einstellungen"); await saveSettings({ calendarToken: secret(18) }); return ok("Neue Kalenderadresse erstellt. Die alte gilt nicht mehr."); });
export const createToken = act(async (fd) => { const me = await need("einstellungen"), d = read(z.object({ name: str("Der Name"), write: bool }), fd), t = `stb_${secret(30)}`; const [r] = await db.insert(apiTokens).values({ ...d, hash: sha256(t), hint: t.slice(0, 8) }).returning(); await logChange(db, me, "schluessel", r.id, "angelegt", { name: d.name }); return ok("Schlüssel erstellt.", undefined, { token: t }); });
export const deleteToken = act(async (fd) => { const me = await need("einstellungen"), id = uid.parse(fd.get("id")); await db.delete(apiTokens).where(eq(apiTokens.id, id)); await logChange(db, me, "schluessel", id, "gelöscht"); return ok("Schlüssel gelöscht."); });
export const createWebhook = act(async (fd) => { await need("einstellungen"); const u = url.parse(fd.get("url")), events = fd.getAll("event").map(String).filter((e) => e in EVENTS); if (!u) throw new Error("Die Adresse fehlt."); if (!events.length) throw new Error("Wähle mindestens ein Ereignis."); await assertPublicUrl(u); const s = secret(24); await db.insert(webhooks).values({ url: u, events, secret: s }); return ok("Webhook angelegt.", undefined, { secret: s }); });
export const deleteWebhook = act(async (fd) => { await need("einstellungen"); await db.delete(webhooks).where(eq(webhooks.id, uid.parse(fd.get("id")))); return ok("Gelöscht."); });
export const testConnection = act(async (fd) => { const me = await need("einstellungen"); if (fd.get("what") === "sevdesk") return ok(`sevdesk antwortet: ${await testSevdesk()}`); if (!mailReady()) throw new Error("Der Mailversand ist nicht eingerichtet. Trage SMTP_URL ein."); await sendMail(me.email, "Testnachricht von Standby", "Der Mailversand funktioniert."); return ok(`Testnachricht an ${me.email} verschickt.`); });
export const retryMail = act(async (fd) => { await need("einstellungen"); await db.update(outbox).set({ tries: 0, error: null }).where(eq(outbox.id, uid.parse(fd.get("id")))); return ok("Wird erneut verschickt."); });

export const saveVehicle = act(async (fd) => { await need("crew"); const d = read(z.object({ name: str("Der Name"), plate: txt, payloadKg: int, volumeL: int, inspectionDue: day }), fd); await db.insert(vehicles).values(d); return ok("Fahrzeug angelegt."); });
export const deleteVehicle = act(async (fd) => { await need("crew"); await db.delete(vehicles).where(eq(vehicles.id, uid.parse(fd.get("id")))); return ok("Gelöscht."); });
export const clock = act(async (fd) => {
  const me = await need("scan"), [open] = await db.select().from(timeEntries).where(and(eq(timeEntries.userId, me.id), isNull(timeEntries.endedAt)));
  if (open) { await db.update(timeEntries).set({ endedAt: new Date() }).where(eq(timeEntries.id, open.id)); return ok("Going off air. Zeit gespeichert."); }
  await db.insert(timeEntries).values({ userId: me.id, projectId: optUid.parse(fd.get("projectId")), startedAt: new Date() }); return ok("Zeit läuft.");
});
export const addTime = act(async (fd) => {
  const me = await need("scan"), d = read(z.object({ projectId: optUid, date: z.string().regex(/^\d{4}-\d\d-\d\d$/, "Der Tag fehlt."), from: z.string().regex(/^\d\d:\d\d/, "Der Beginn fehlt."), to: z.string().regex(/^\d\d:\d\d/, "Das Ende fehlt."), pauseMin: int, note: txt }), fd);
  const off = new Date(`${d.date}T12:00:00Z`).toLocaleString("en", { timeZone: "Europe/Berlin", timeZoneName: "longOffset" }).match(/GMT([+-]\d\d:\d\d)/)?.[1] ?? "+01:00", a = new Date(`${d.date}T${d.from.slice(0, 5)}:00${off}`); let b = new Date(`${d.date}T${d.to.slice(0, 5)}:00${off}`); if (b <= a) b = new Date(b.getTime() + 864e5);
  await db.insert(timeEntries).values({ userId: me.id, projectId: d.projectId, startedAt: a, endedAt: b, pauseMin: d.pauseMin ?? 0, note: d.note }); return ok("Zeit eingetragen.");
});
export const deleteTime = act(async (fd) => { const me = await need("scan"), id = uid.parse(fd.get("id")); await db.delete(timeEntries).where(and(eq(timeEntries.id, id), me.role === "admin" ? undefined : eq(timeEntries.userId, me.id))); return ok("Gelöscht."); });
