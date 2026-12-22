/** Hintergrunddienst: E-Mails, Webhooks, ablaufende Vormerkungen, Firmware-Prüfung und Erinnerungen. */
import { createHmac } from "node:crypto";
import { and, asc, eq, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { contacts, db, inspections, items, licenses, models, outbox, pool, projects, reservations, settings, webhookQueue, webhooks } from "../src/db";
import { checkAllFirmware, firmwareView } from "../src/lib/firmware";
import { addDays, dLong, today } from "../src/lib/format";
import { withdrawOffers } from "../src/lib/offer-status";
import { logChange, queueMail } from "../src/lib/log";
import { mailReady, sendMail } from "../src/lib/mailer";
import { assertPublicUrl } from "../src/lib/net";
import { baseUrl, loadSettings } from "../src/lib/settings";

const say = (...a: unknown[]) => console.log(new Date().toISOString().slice(0, 19), ...a);
async function mails() {
  if (!mailReady()) return;
  for (const m of await db.select().from(outbox).where(and(isNull(outbox.sentAt), lt(outbox.tries, 5))).orderBy(asc(outbox.createdAt)).limit(20)) {
    try { await sendMail(m.to, m.subject, m.body); await db.update(outbox).set({ sentAt: new Date(), error: null }).where(eq(outbox.id, m.id)); } catch (e) { await db.update(outbox).set({ tries: m.tries + 1, error: (e as Error).message.slice(0, 300) }).where(eq(outbox.id, m.id)); say("Mail nicht verschickt:", (e as Error).message); }
  }
}
async function hooks() {
  for (const { q, w } of await db.select({ q: webhookQueue, w: webhooks }).from(webhookQueue).innerJoin(webhooks, eq(webhooks.id, webhookQueue.webhookId)).where(and(isNull(webhookQueue.doneAt), lte(webhookQueue.nextAt, new Date()), lt(webhookQueue.tries, 8))).limit(50)) {
    const body = JSON.stringify({ id: q.id, ereignis: q.event, daten: q.payload, zeit: new Date().toISOString() }); let status: string, good = false;
    try { await assertPublicUrl(w.url); const r = await fetch(w.url, { method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/json", "X-Standby-Event": q.event, "X-Standby-Signature": `sha256=${createHmac("sha256", w.secret).update(body).digest("hex")}` } }); good = r.ok; status = `${r.status}`; } catch (e) { status = (e as Error).message.slice(0, 120); }
    await db.update(webhookQueue).set(good ? { doneAt: new Date() } : { tries: q.tries + 1, nextAt: new Date(Date.now() + 60_000 * 2 ** q.tries) }).where(eq(webhookQueue.id, q.id)); await db.update(webhooks).set({ lastStatus: status, lastAt: new Date() }).where(eq(webhooks.id, w.id));
  }
  await db.delete(webhookQueue).where(sql`${webhookQueue.doneAt} < now() - interval '14 days'`);
}
/** Vormerkungen aus dem Shop laufen nach der eingestellten Zeit ab, die Geräte werden wieder frei. */
export async function expireHolds() {
  for (const p of await db.select().from(projects).where(and(eq(projects.status, "anfrage"), lt(projects.holdUntil, new Date())))) await db.transaction(async (tx) => {
    const [x] = await tx.update(projects).set({ status: "abgesagt", holdUntil: null }).where(and(eq(projects.id, p.id), eq(projects.status, "anfrage"), lt(projects.holdUntil, new Date()))).returning(); if (!x) return;
    await withdrawOffers(tx, p.id);
    await tx.delete(reservations).where(and(eq(reservations.projectId, p.id), inArray(reservations.state, ["angefragt", "reserviert"]))); await logChange(tx, null, "projekt", p.id, "vormerkung abgelaufen"); const s = await loadSettings(tx); await queueMail(tx, s.email, `Vormerkung abgelaufen: ${p.name}`, `Die Geräte für „${p.name}“ sind wieder frei, weil niemand rechtzeitig geantwortet hat.\n\n${baseUrl(s)}/projekte/${p.id}`); say("Vormerkung abgelaufen:", p.number);
  });
}
/** Führt etwas höchstens einmal am Tag aus, auch wenn der Dienst neu startet. */
async function daily(key: string, hour: number, fn: () => Promise<void>) {
  const now = new Date(), h = Number(now.toLocaleString("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hour12: false })), t = today(); if (h < hour) return;
  const r = await db.insert(settings).values({ key: `job:${key}`, value: t }).onConflictDoUpdate({ target: settings.key, set: { value: t }, setWhere: sql`${settings.value} <> ${JSON.stringify(t)}::jsonb` }).returning(); if (!r.length) return; say("Tagesaufgabe:", key); await fn();
}
async function reminders() {
  const t = today(), s = await loadSettings(), b = baseUrl(s), out: string[] = [], nm = (m: { manufacturer: string; name: string }) => `${m.manufacturer} ${m.name}`.trim();
  for (const r of await db.select({ i: items, m: models }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(and(isNull(items.archivedAt), eq(items.warrantyUntil, addDays(t, 60))))) out.push(`Garantie endet in 60 Tagen: ${nm(r.m)}, ${r.i.number}`);
  for (const r of await db.select({ x: inspections, i: items, m: models }).from(inspections).innerJoin(items, eq(items.id, inspections.itemId)).innerJoin(models, eq(models.id, items.modelId)).where(and(isNull(items.archivedAt), isNull(inspections.remindedAt), lte(inspections.nextDue, addDays(t, 14))))) { out.push(`${r.x.title} fällig am ${dLong(r.x.nextDue)}: ${nm(r.m)}, ${r.i.number}`); await db.update(inspections).set({ remindedAt: new Date() }).where(eq(inspections.id, r.x.id)); }
  for (const l of await db.select().from(licenses).where(eq(licenses.expiresAt, addDays(t, 14)))) out.push(`${l.name} ${l.autoRenew && !l.cancelPlanned ? "verlängert sich" : "läuft aus"} am ${dLong(l.expiresAt)}`);
  for (const l of await db.select().from(licenses).where(and(lt(licenses.expiresAt, t), eq(licenses.autoRenew, true), eq(licenses.cancelPlanned, false)))) { const every = /monat/i.test(l.type) ? 1 : 12; let d = l.expiresAt!; while (d < t) d = (await import("../src/lib/format")).addMonths(d, every); await db.update(licenses).set({ expiresAt: d }).where(eq(licenses.id, l.id)); }
  for (const { p, c } of await db.select({ p: projects, c: contacts }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(and(eq(projects.status, "live"), lt(projects.endsOn, t)))) { out.push(`Überfällig seit ${dLong(p.endsOn)}: ${p.name}`); if (p.source === "leihgabe" && c?.email && !p.remindedAt) { await queueMail(db, c.email, "Kleine Erinnerung an die Rückgabe", `Hallo ${c.person || c.name},\n\nverabredet war die Rückgabe meiner Technik am ${dLong(p.endsOn)}. Magst du dich kurz melden, wann es passt?\n\nViele Grüße\n${s.owner || s.company}`); await db.update(projects).set({ remindedAt: new Date() }).where(eq(projects.id, p.id)); } }
  if (out.length) await queueMail(db, s.email, `Standby: ${out.length} ${out.length === 1 ? "Hinweis" : "Hinweise"} für heute`, `${out.map((o) => `- ${o}`).join("\n")}\n\n${b}`);
}
async function firmware() {
  const before = new Map((await db.select().from(models)).map((m) => [m.id, m.firmwareLatest])), n = await checkAllFirmware(), after = await db.select({ m: models, inst: items.firmwareInstalled }).from(models).innerJoin(items, eq(items.modelId, models.id)).where(isNull(items.archivedAt)), s = await loadSettings();
  const fresh = [...new Map(after.filter((x) => x.m.firmwareLatest !== before.get(x.m.id) && firmwareView(x.m, x.inst).key === "update").map((x) => [x.m.id, x.m])).values()], bad = [...new Set(after.filter((x) => x.m.firmwareState === "fehler").map((x) => `${x.m.manufacturer} ${x.m.name}`))]; say(`Firmware geprüft: ${n} Modelle, ${fresh.length} neu, ${bad.length} fehlgeschlagen`);
  if (fresh.length) await queueMail(db, s.email, `Neue Firmware für ${fresh.length === 1 ? `${fresh[0].manufacturer} ${fresh[0].name}` : `${fresh.length} Modelle`}`, `${fresh.map((m) => `- ${m.manufacturer} ${m.name}: ${m.firmwareLatest}\n  ${m.firmwareNotesUrl ?? ""}`).join("\n")}\n\nVor laufenden Produktionen besser nicht wechseln.\n\n${baseUrl(s)}/care`);
}
const guard = async (name: string, fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { say(`Fehler bei ${name}:`, (e as Error).message); } };
async function tick() { await guard("Vormerkungen", expireHolds); await guard("Erinnerungen", () => daily("erinnerungen", 7, reminders)); await guard("Firmware", () => daily("firmware", 3, firmware)); await guard("E-Mail", mails); await guard("Webhooks", hooks); }
if (process.argv.includes("--einmal")) { await tick(); await pool.end(); } else {
  say("standby. Hintergrunddienst läuft"); let stop = false; for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => { stop = true; void pool.end().then(() => process.exit(0)); });
  while (!stop) { await tick(); await new Promise((r) => setTimeout(r, 30_000)); }
}
