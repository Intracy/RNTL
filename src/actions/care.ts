"use server";
import { eq, inArray } from "drizzle-orm";
import { db, foundMessages, inspectionLogs, inspections, items, repairs } from "@/db";
import { act, ok, read } from "@/lib/action";
import { isUpload, storeFile } from "@/lib/files";
import { addMonths, today } from "@/lib/format";
import { emit, logChange } from "@/lib/log";
import { need } from "@/lib/session";
import { findItem } from "@/lib/availability";
import { bool, day, int, money, reqDay, str, txt, uid, z } from "@/lib/zod";

export const reportDamage = act(async (fd) => {
  const me = await need("scan"), d = read(z.object({ code: str("Das Gerät"), title: str("Die Beschreibung"), description: txt, blocks: bool, chargeCustomer: bool, dueOn: day }), fd), hit = await findItem(db, d.code);
  if (!hit) throw new Error("Dieses Gerät gibt es nicht. Gib die Inventarnummer ein, zum Beispiel K-002.");
  const { code: _c, ...v } = d;
  await db.transaction(async (tx) => {
    const [r] = await tx.insert(repairs).values({ ...v, itemId: hit.item.id, reportedBy: me.name }).returning();
    for (const f of fd.getAll("photo")) if (isUpload(f)) await storeFile(tx, f, { entity: "reparatur", entityId: r.id, kind: "schaden" });
    if (d.blocks && hit.model.kind !== "menge") await tx.update(items).set({ base: "service", baseNote: d.title }).where(eq(items.id, hit.item.id));
    await logChange(tx, me, "geraet", hit.item.id, "schaden", { titel: d.title }); await emit(tx, "schaden.neu", { nummer: hit.item.number, geraet: hit.model.name, titel: d.title });
  });
  return ok("Schaden gespeichert.", String(fd.get("to") || "") || undefined);
});
export const updateRepair = act(async (fd) => {
  const me = await need("care"), id = uid.parse(fd.get("id")), d = read(z.object({ state: z.enum(["gemeldet", "in Arbeit", "beim Händler", "Ersatzteil bestellt", "fertig"]), cost: money, dueOn: day, description: txt }), fd), done = d.state === "fertig";
  await db.transaction(async (tx) => {
    const [r] = await tx.update(repairs).set({ state: d.state, dueOn: d.dueOn, description: d.description, ...(d.cost != null ? { cost: d.cost } : {}), doneAt: done ? new Date() : null }).where(eq(repairs.id, id)).returning();
    if (done) { const open = (await tx.select().from(repairs).where(eq(repairs.itemId, r.itemId))).some((x) => !x.doneAt && x.blocks); if (!open) await tx.update(items).set({ base: "ok", baseNote: null }).where(eq(items.id, r.itemId)); }
    await logChange(tx, me, "geraet", r.itemId, "reparatur", { stand: d.state });
  });
  return ok(done ? "Repariert. Back on Standby." : "Gespeichert.", done ? "/care" : undefined);
});
export const passWrap = act(async (fd) => {
  const me = await need("care"), ids = fd.getAll("id").map((i) => uid.parse(i)); if (!ids.length) throw new Error("Wähle zuerst Geräte aus.");
  await db.update(items).set({ base: "ok", baseNote: null }).where(inArray(items.id, ids)); for (const i of ids) await logChange(db, me, "geraet", i, "geprüft"); return ok(ids.length === 1 ? "Back on Standby." : `${ids.length} Geräte Back on Standby.`);
});
export const addInspection = act(async (fd) => {
  await need("care"); const d = read(z.object({ codes: str("Die Inventarnummer", 2000), title: str("Die Prüfung"), intervalMonths: int, nextDue: reqDay("Der nächste Termin") }), fd);
  const hits = await Promise.all(d.codes.split(/[\s,;]+/).filter(Boolean).map(async (c) => ({ c, hit: await findItem(db, c) }))), bad = hits.find((h) => !h.hit); if (bad) throw new Error(`${bad.c} gibt es nicht.`);
  await db.insert(inspections).values(hits.map((h) => ({ itemId: h.hit!.item.id, title: d.title, intervalMonths: Math.max(1, d.intervalMonths ?? 12), nextDue: d.nextDue }))); return ok("Prüfung geplant.");
});
export const finishInspection = act(async (fd) => {
  const me = await need("care"), id = uid.parse(fd.get("id")), passed = fd.get("passed") === "true", note = txt.parse(fd.get("note"));
  await db.transaction(async (tx) => {
    const [i] = await tx.select().from(inspections).where(eq(inspections.id, id)); await tx.insert(inspectionLogs).values({ inspectionId: id, passed, note, by: me.name });
    if (passed) await tx.update(inspections).set({ nextDue: addMonths(today(), i.intervalMonths), remindedAt: null }).where(eq(inspections.id, id));
    else { await tx.insert(repairs).values({ itemId: i.itemId, title: `${i.title} nicht bestanden`, description: note, reportedBy: me.name }); await tx.update(items).set({ base: "service", baseNote: `${i.title} nicht bestanden` }).where(eq(items.id, i.itemId)); }
    await logChange(tx, me, "geraet", i.itemId, "prüfung", { titel: i.title, bestanden: passed });
  });
  return ok(passed ? "Prüfung bestanden." : "Nicht bestanden, das Gerät ist gesperrt.");
});
export const deleteInspection = act(async (fd) => { await need("care"); await db.delete(inspections).where(eq(inspections.id, uid.parse(fd.get("id")))); return ok("Gelöscht."); });
export const readFound = act(async (fd) => { await need("care"); await db.update(foundMessages).set({ readAt: new Date() }).where(eq(foundMessages.id, uid.parse(fd.get("id")))); return ok("Erledigt."); });
