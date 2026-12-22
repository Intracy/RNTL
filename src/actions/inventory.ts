"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { batteryLogs, db, files, invoices, items, licenses, locations, modelParts, models, projectLines, reservations, stocktakes, stocktakeScans, type InvoiceLine } from "@/db";
import { act, ok, read } from "@/lib/action";
import { aiReady, readReceipt } from "@/lib/ai";
import { findItem } from "@/lib/availability";
import { parseCsv } from "@/lib/csv";
import { CATEGORIES, CATEGORY_NAMES } from "@/lib/domain";
import { isUpload, removeFile, storeBuffer, storeFile } from "@/lib/files";
import { checkFirmware, guessModule, MODULES } from "@/lib/firmware";
import { parseEur, plural } from "@/lib/format";
import { randomCode } from "@/lib/ids";
import { nextNumber } from "@/lib/numbers";
import { diff, emit, logChange } from "@/lib/log";
import { parseEInvoice, xmlFromPdf, type Receipt } from "@/lib/receipts";
import { can, need } from "@/lib/session";
import { listVouchers, voucherFile } from "@/lib/sevdesk";
import { bool, day, int, money, num, opt, optUid, reqDay, str, txt, uid, url, z } from "@/lib/zod";

const cat = z.string().refine((c) => c in CATEGORIES, "Wähle eine Kategorie.");
const modelShape = z.object({
  manufacturer: txt, name: str("Der Modellname"), category: cat, kind: z.enum(["einzel", "menge", "case", "set"]), description: txt, includes: txt, mount: opt, batteryType: opt,
  manufacturerUrl: url, supportUrl: url, manualUrl: url, weightG: int, volumeL: num, powerW: int, minStock: int, bufferDays: int, originCountry: opt, customsCode: opt,
  firmwareUrl: url, firmwareModule: opt, firmwareName: opt, shopVisible: bool, specs: txt,
});
const specsOf = (t: string) => Object.fromEntries(t.split("\n").map((l) => l.split(/:(.*)/s).map((x) => x?.trim())).filter(([a, b]) => a && b)) as Record<string, string>;
function modelValues(fd: FormData, prices: boolean) {
  const { specs, bufferDays, firmwareModule, ...d } = read(modelShape, fd);
  const p = prices ? read(z.object({ dayPrice: money, weekPrice: money, deposit: money }), fd) : {};
  return { ...d, ...p, bufferDays: bufferDays ?? 0, specs: specsOf(specs), firmwareModule: firmwareModule && firmwareModule in MODULES ? firmwareModule : d.firmwareUrl ? guessModule(d.manufacturer) : null };
}
const itemShape = z.object({
  serial: opt, rfid: opt, quantity: int, locationId: optUid, caseId: optUid, condition: z.enum(["A", "B", "C", "D"]).catch("A"), hours: int, cycles: int, wattHours: int, capacityPct: int, firmwareInstalled: opt, warrantyUntil: day, notes: txt, custom: txt, includesOwn: opt, shop: z.enum(["", "ja", "nein"]).catch(""),
});
const valueShape = z.object({
  dealer: opt, purchaseDate: day, priceNet: money, priceGross: money, valueNote: opt, depreciation: z.enum(["auto", "linear", "degressiv", "gwg", "sammel", "keine"]).catch("auto"), depreciationYears: int, marketValue: money, insuredValue: money, policy: opt, invoiceId: optUid,
});
function itemValues(fd: FormData, values: boolean) {
  const { quantity, custom, includesOwn, shop, rfid, ...d } = read(itemShape, fd);
  const v = values ? read(valueShape, fd) : null;
  return { ...d, rfid: rfid?.toUpperCase() ?? null, quantity: Math.max(1, quantity ?? 1), custom: specsOf(custom), includes: includesOwn, shopVisible: shop ? shop === "ja" : null, ...(v ? { ...v, depreciationYears: v.depreciationYears || 7 } : {}) };
}

export const createItem = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), values = can(me, "werte"), prices = can(me, "angebote");
  const existing = String(fd.get("modelId") || ""), count = Math.min(50, Math.max(1, Number(fd.get("count")) || 1));
  const result = await db.transaction(async (tx) => {
    let modelId = existing;
    if (modelId) uid.parse(modelId); else { const [m] = await tx.insert(models).values(modelValues(fd, prices)).returning({ id: models.id }); modelId = m.id; }
    const [m] = await tx.select().from(models).where(eq(models.id, modelId));
    if (!m) throw new Error("Wähle ein Modell.");
    const photo = fd.get("photo");
    if (isUpload(photo)) { const f = await storeFile(tx, photo, { entity: "modell", entityId: modelId, kind: "foto", isPublic: true }); if (!f.mime.startsWith("image/")) throw new Error("Das Foto muss ein Bild sein."); await tx.update(models).set({ image: `/api/files/${f.id}` }).where(eq(models.id, modelId)); }
    if (m.kind === "set") return { id: null as string | null, modelId };
    const own = itemValues(fd, values), ids: string[] = [];
    const wanted = String(fd.get("number") || "").trim().toUpperCase();
    for (let i = 0; i < (m.kind === "menge" ? 1 : count); i++) {
      const number = wanted && i === 0 ? wanted : await nextNumber(tx, m.category, m.kind);
      const [it] = await tx.insert(items).values({ ...own, modelId, number, code: randomCode(), ...(i > 0 ? { serial: null, rfid: null } : {}) }).returning({ id: items.id });
      ids.push(it.id);
      await logChange(tx, me, "geraet", it.id, "angelegt", { nummer: number, modell: m.name });
      await emit(tx, "geraet.neu", { nummer: number, hersteller: m.manufacturer, modell: m.name });
    }
    return { id: ids[0], modelId, ids };
  });
  revalidatePath("/inventar");
  const n = result.ids?.length ?? 0;
  return ok(n > 1 ? `${n} Geräte angelegt.` : "Angelegt.", fd.get("then") === "etikett" && result.ids ? `/inventar/etiketten?ids=${result.ids.join(",")}` : result.id ? `/inventar?g=${result.id}` : `/inventar/sets`);
});
export const updateItem = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), id = uid.parse(fd.get("id")), values = can(me, "werte");
  await db.transaction(async (tx) => {
    const [old] = await tx.select().from(items).where(eq(items.id, id)), next = itemValues(fd, values), number = str("Die Inventarnummer", 20).parse(fd.get("number")).toUpperCase();
    if (!old) throw new Error("Dieses Gerät gibt es nicht mehr.");
    if (next.caseId === id) throw new Error("Ein Case kann nicht in sich selbst liegen.");
    for (let c = next.caseId, i = 0; c && i < 10; i++) { const [p] = await tx.select({ caseId: items.caseId }).from(items).where(eq(items.id, c)); c = p?.caseId ?? null; if (c === id) throw new Error("Das Case liegt schon in diesem Gerät."); }
    await tx.update(items).set({ ...next, number }).where(eq(items.id, id));
    await logChange(tx, me, "geraet", id, "geändert", diff(old as Record<string, unknown>, { ...next, number }));
  });
  return ok("Gespeichert.", `/inventar?g=${id}`);
});
export const updateModel = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), id = uid.parse(fd.get("id"));
  await db.transaction(async (tx) => {
    const [old] = await tx.select().from(models).where(eq(models.id, id)), next = modelValues(fd, can(me, "angebote"));
    if (old.kind !== next.kind) { const [u] = await tx.select({ id: items.id }).from(items).where(eq(items.modelId, id)).limit(1); if (u) throw new Error("Die Geräteart lässt sich nur ändern, solange noch kein Gerät dazu angelegt ist."); }
    await tx.update(models).set(next).where(eq(models.id, id));
    const photo = fd.get("photo");
    if (isUpload(photo)) { const f = await storeFile(tx, photo, { entity: "modell", entityId: id, kind: "foto", isPublic: true }); await tx.update(models).set({ image: `/api/files/${f.id}` }).where(eq(models.id, id)); }
    await logChange(tx, me, "modell", id, "geändert", diff(old as Record<string, unknown>, next));
  });
  return ok("Gespeichert.");
});
export const setParts = act(async (fd) => {
  await need("inventar.bearbeiten");
  const parentId = uid.parse(fd.get("parentId")), childId = uid.parse(fd.get("childId")), qty = Number(fd.get("qty") ?? 1);
  if (parentId === childId) throw new Error("Ein Modell kann nicht zu sich selbst gehören.");
  if (qty <= 0) await db.delete(modelParts).where(and(eq(modelParts.parentId, parentId), eq(modelParts.childId, childId)));
  else await db.insert(modelParts).values({ parentId, childId, qty }).onConflictDoUpdate({ target: [modelParts.parentId, modelParts.childId], set: { qty } });
  return ok("Gespeichert.");
});
export const archiveItem = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), id = uid.parse(fd.get("id")), reason = String(fd.get("reason") || "ausgemustert");
  const [r] = await db.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.itemId, id), inArray(reservations.state, ["reserviert", "gepackt", "draussen"]))).limit(1);
  if (r && reason !== "gestohlen" && reason !== "verloren") throw new Error("Das Gerät ist noch für eine Produktion eingeplant oder draußen.");
  await db.transaction(async (tx) => {
    if (r) await tx.delete(reservations).where(and(eq(reservations.itemId, id), inArray(reservations.state, ["angefragt", "reserviert", "gepackt", "draussen"])));
    await tx.update(items).set({ archivedAt: new Date(), archivedReason: reason, caseId: null }).where(eq(items.id, id)); await logChange(tx, me, "geraet", id, "archiviert", { grund: reason });
  });
  return ok("Archiviert. Rechnung, Restwert und Verlauf bleiben erhalten.");
});
export const restoreItem = act(async (fd) => { const me = await need("inventar.bearbeiten"), id = uid.parse(fd.get("id")); await db.update(items).set({ archivedAt: null, archivedReason: null }).where(eq(items.id, id)); await logChange(db, me, "geraet", id, "zurückgeholt"); return ok("Das Gerät ist zurück im Inventar."); });
export const setBase = act(async (fd) => {
  const me = await need("care"), ids = String(fd.get("ids")).split(",").map((i) => uid.parse(i)), base = z.enum(["ok", "wrap", "service", "offline"]).parse(fd.get("base"));
  await db.update(items).set({ base, baseNote: opt.parse(fd.get("note")) }).where(inArray(items.id, ids));
  for (const id of ids) await logChange(db, me, "geraet", id, "status", { auf: base });
  return ok(base === "ok" ? "Back on Standby." : "Gespeichert.");
});
export const bulkItems = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), ids = fd.getAll("id").map((i) => uid.parse(i)), locationId = uid.parse(fd.get("locationId"));
  if (!ids.length) throw new Error("Wähle zuerst Geräte aus.");
  await db.update(items).set({ locationId }).where(inArray(items.id, ids));
  const [l] = await db.select().from(locations).where(eq(locations.id, locationId));
  for (const id of ids) await logChange(db, me, "geraet", id, "umgelagert", { nach: `${l.site}, ${l.name}` });
  return ok(`${plural(ids.length, "Gerät", "Geräte")} nach ${l.name} umgelagert.`);
});
export const putInCase = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), caseId = uid.parse(fd.get("caseId")), raw = String(fd.get("code") || "");
  const hit = await findItem(db, raw);
  if (!hit) throw new Error("Dieses Gerät gibt es nicht.");
  if (hit.item.id === caseId) throw new Error("Ein Case kann nicht in sich selbst liegen.");
  await db.update(items).set({ caseId }).where(eq(items.id, hit.item.id)); await logChange(db, me, "geraet", hit.item.id, "ins Case gelegt");
  return ok(`${hit.item.number} liegt jetzt im Case.`);
});
export const takeFromCase = act(async (fd) => { const me = await need("inventar.bearbeiten"), id = uid.parse(fd.get("id")); await db.update(items).set({ caseId: null }).where(eq(items.id, id)); await logChange(db, me, "geraet", id, "aus dem Case genommen"); return ok("Herausgenommen."); });
export const markLabeled = act(async (fd) => { await need("inventar.sehen"); const ids = String(fd.get("ids")).split(",").map((i) => uid.parse(i)); await db.update(items).set({ labeledAt: new Date() }).where(inArray(items.id, ids)); return ok("Als beklebt vermerkt."); });
export const saveLocation = act(async (fd) => { await need("inventar.bearbeiten"); const d = read(z.object({ name: str("Der Lagerort"), site: txt }), fd); await db.insert(locations).values({ name: d.name, site: d.site || "Hauptlager" }); return ok("Lagerort angelegt."); });
export const deleteLocation = act(async (fd) => { await need("inventar.bearbeiten"); await db.delete(locations).where(eq(locations.id, uid.parse(fd.get("id")))); return ok("Gelöscht."); });

export const uploadFile = act(async (fd) => {
  const entity = z.enum(["geraet", "modell", "projekt"]).parse(fd.get("entity")), me = await need(entity === "projekt" ? "projekte.bearbeiten" : "inventar.bearbeiten"), f = fd.get("file"), kind = String(fd.get("kind") || "dokument");
  if (!isUpload(f)) throw new Error("Wähle zuerst eine Datei.");
  if (kind === "rechnung" && !can(me, "werte")) throw new Error("Dafür fehlt dir das Recht.");
  await storeFile(db, f, { entity, entityId: uid.parse(fd.get("entityId")), kind, isPublic: entity === "modell" && kind === "handbuch" });
  return ok("Datei gespeichert.");
});
export const deleteFile = act(async (fd) => {
  const id = uid.parse(fd.get("id")), [f] = await db.select().from(files).where(eq(files.id, id));
  await need(f?.entity === "projekt" ? "projekte.bearbeiten" : f?.kind === "rechnung" ? "werte" : "inventar.bearbeiten");
  if (f?.entity === "beleg") throw new Error("Belege bleiben unverändert gespeichert.");
  await removeFile(id); return ok("Datei gelöscht.");
});

/* ── Belege ── */
async function parse(b: Buffer, mime: string): Promise<Receipt | null> {
  if (/xml/.test(mime)) return parseEInvoice(b.toString("utf8"));
  if (mime === "application/pdf") { const x = await xmlFromPdf(b); const r = x && parseEInvoice(x); if (r) return r; }
  return aiReady() && /pdf|jpeg|png|webp/.test(mime) ? readReceipt(b, mime) : null;
}
export const uploadReceipt = act(async (fd) => {
  const me = await need("werte"), f = fd.get("file");
  if (!isUpload(f)) throw new Error("Wähle zuerst eine Rechnung.");
  const b = Buffer.from(await f.arrayBuffer()), mime = f.type === "text/xml" ? "application/xml" : f.type;
  const file = await storeBuffer(db, b, { name: f.name, mime, entity: "beleg", kind: "rechnung" });
  let r: Receipt | null = null, note: string | null = null;
  try { r = await parse(b, mime); } catch (e) { note = e instanceof Error ? e.message : null; }
  const [inv] = await db.insert(invoices).values({ fileId: file.id, dealer: r?.dealer ?? "", number: r?.number ?? "", date: r?.date ?? null, net: r?.net, gross: r?.gross, lines: r?.lines ?? [], source: r?.via === "xml" ? "E-Rechnung" : r ? "KI-Erkennung" : "Von Hand", note }).returning();
  await logChange(db, me, "beleg", inv.id, "hochgeladen", { datei: f.name });
  return ok(r ? "Ausgelesen. Bitte prüfen und bestätigen." : "Gespeichert. Die Werte trägst du von Hand ein.", `/inventar/belege/${inv.id}`);
});
export const importVouchers = act(async () => {
  const me = await need("werte"), list = await listVouchers(); let n = 0;
  for (const v of list) {
    const [have] = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.sevdeskId, String(v.id))); if (have) continue;
    const doc = v.document ? await voucherFile(String(v.id)) : null, file = doc ? await storeBuffer(db, doc.data, { name: doc.name, mime: doc.mime, entity: "beleg", kind: "rechnung" }).catch(() => null) : null;
    await db.insert(invoices).values({ sevdeskId: String(v.id), fileId: file?.id, dealer: v.supplierName ?? "", number: v.description ?? "", date: v.voucherDate?.slice(0, 10), net: parseEur(v.sumNet), gross: parseEur(v.sumGross), source: "sevdesk", lines: [{ title: v.description ?? "Beleg", qty: 1, net: parseEur(v.sumNet) ?? 0 }] }); n++;
  }
  await logChange(db, me, "beleg", "sevdesk", "abgerufen", { neu: n });
  return ok(n ? `${plural(n, "neuer Beleg", "neue Belege")} aus sevdesk.` : "Keine neuen Belege.");
});
export const saveReceipt = act(async (fd) => {
  const me = await need("werte"), id = uid.parse(fd.get("id")), d = read(z.object({ dealer: str("Der Händler"), number: txt, date: reqDay("Das Rechnungsdatum"), net: money, gross: money }), fd);
  const lines: InvoiceLine[] = fd.getAll("title").map((t, i) => ({ title: String(t).trim(), qty: Math.max(1, Number(fd.getAll("qty")[i]) || 1), net: parseEur(fd.getAll("lineNet")[i]) ?? 0, serial: String(fd.getAll("serial")[i] ?? "").trim() || undefined })).filter((l) => l.title);
  await db.update(invoices).set({ ...d, lines: lines.map((l, i) => ({ ...l, itemIds: undefined, ...{ i } })).map(({ i: _i, ...l }) => l) }).where(eq(invoices.id, id));
  await logChange(db, me, "beleg", id, "geprüft");
  return ok("Gespeichert.");
});
/** Legt aus einer Rechnungsposition Geräte an oder schreibt die Werte in ein vorhandenes. */
export const bookLine = act(async (fd) => {
  const me = await need("werte"), id = uid.parse(fd.get("id")), i = Number(fd.get("line")), target = String(fd.get("target") || "");
  const out = await db.transaction(async (tx) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update"), line = inv?.lines[i];
    if (!line) throw new Error("Diese Position gibt es nicht mehr.");
    if (line.itemIds?.length) throw new Error("Diese Position ist schon zugeordnet.");
    if (!inv.date) throw new Error("Trage zuerst das Rechnungsdatum ein und speichere.");
    const each = Math.round(line.net / line.qty), rate = inv.net && inv.gross ? inv.gross / inv.net : 1.19;
    const value = { invoiceId: id, dealer: inv.dealer, purchaseDate: inv.date, warrantyUntil: `${Number(inv.date.slice(0, 4)) + 2}${inv.date.slice(4)}` };
    let ids: string[] = [];
    if (target.startsWith("item:")) {
      const itemId = uid.parse(target.slice(5)); await tx.update(items).set({ ...value, priceNet: line.net, priceGross: Math.round(line.net * rate), ...(line.serial ? { serial: line.serial } : {}) }).where(eq(items.id, itemId)); ids = [itemId];
    } else {
      let modelId: string;
      if (target.startsWith("model:")) modelId = uid.parse(target.slice(6)); else { const c = cat.parse(fd.get("category")); const [m] = await tx.insert(models).values({ name: str("Der Modellname").parse(fd.get("name") || line.title), manufacturer: String(fd.get("manufacturer") || ""), category: c, kind: fd.get("bulk") === "on" ? "menge" : "einzel", replacementValue: each }).returning(); modelId = m.id; }
      const [m] = await tx.select().from(models).where(eq(models.id, modelId)), bulk = m.kind === "menge";
      for (let k = 0; k < (bulk ? 1 : Math.min(50, line.qty)); k++) {
        const number = await nextNumber(tx, m.category, m.kind);
        const [it] = await tx.insert(items).values({ modelId, number, code: randomCode(), quantity: bulk ? line.qty : 1, serial: k === 0 ? line.serial : null, ...value, priceNet: bulk ? line.net : each, priceGross: Math.round((bulk ? line.net : each) * rate) }).returning(); ids.push(it.id);
        await logChange(tx, me, "geraet", it.id, "aus Rechnung angelegt", { beleg: inv.number });
      }
    }
    const lines = inv.lines.map((l, k) => (k === i ? { ...l, itemIds: ids } : l));
    await tx.update(invoices).set({ lines, state: lines.every((l) => l.itemIds?.length) ? "fertig" : "offen" }).where(eq(invoices.id, id));
    return ids;
  });
  return ok(`${plural(out.length, "Gerät", "Geräte")} zugeordnet.`);
});
export const closeReceipt = act(async (fd) => { await need("werte"); await db.update(invoices).set({ state: "fertig" }).where(eq(invoices.id, uid.parse(fd.get("id")))); return ok("Beleg ist abgeschlossen.", "/inventar/belege"); });

/* ── Import, Inventur, Akkus, Lizenzen, Firmware ── */
export const importCsv = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), f = fd.get("file"), values = can(me, "werte");
  if (!isUpload(f)) throw new Error("Wähle zuerst eine CSV-Datei.");
  const rows = parseCsv(await f.text()); if (!rows.length) throw new Error("In der Datei stehen keine Zeilen."); if (rows.length > 5000) throw new Error("Bitte höchstens 5.000 Zeilen auf einmal.");
  const get = (r: Record<string, string>, ...k: string[]) => { for (const x of k) if (r[x]?.trim()) return r[x].trim(); return ""; };
  const isoOf = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ((m) => (m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null))(s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)));
  const n = await db.transaction(async (tx) => {
    let n = 0; const locs = new Map((await tx.select().from(locations)).map((l) => [l.name.toLowerCase(), l.id]));
    for (const [i, r] of rows.entries()) {
      const name = get(r, "modell", "name", "gerät", "geraet"), rawCat = get(r, "kategorie"); if (!name) continue;
      const category = CATEGORY_NAMES.find((c) => c.toLowerCase() === rawCat.toLowerCase()); if (!category) throw new Error(`Zeile ${i + 2}: Die Kategorie „${rawCat || "leer"}“ gibt es nicht. Möglich sind ${CATEGORY_NAMES.join(", ")}.`);
      const manufacturer = get(r, "hersteller", "marke"), qty = Math.max(1, Number(get(r, "menge", "anzahl")) || 1);
      let [m] = await tx.select().from(models).where(and(eq(models.name, name), eq(models.manufacturer, manufacturer)));
      if (!m) [m] = await tx.insert(models).values({ name, manufacturer, category, kind: qty > 1 ? "menge" : "einzel", dayPrice: parseEur(get(r, "tagespreis")), description: get(r, "beschreibung") }).returning();
      const loc = get(r, "lagerort", "ort"); if (loc && !locs.has(loc.toLowerCase())) { const [l] = await tx.insert(locations).values({ name: loc }).returning(); locs.set(loc.toLowerCase(), l.id); }
      const [it] = await tx.insert(items).values({ modelId: m.id, code: randomCode(), number: get(r, "inventarnummer", "nummer").toUpperCase() || (await nextNumber(tx, category, m.kind)), serial: get(r, "seriennummer") || null, quantity: m.kind === "menge" ? qty : 1, locationId: loc ? locs.get(loc.toLowerCase()) : null, notes: get(r, "notiz", "notizen"), ...(values ? { priceNet: parseEur(get(r, "kaufpreis netto", "kaufpreis", "preis")), purchaseDate: isoOf(get(r, "kaufdatum")), dealer: get(r, "händler") || null } : {}) }).returning();
      await logChange(tx, me, "geraet", it.id, "importiert"); n++;
    }
    return n;
  });
  return ok(`${plural(n, "Gerät", "Geräte")} importiert.`, "/inventar?ansicht=liste");
});
export const startStocktake = act(async (fd) => { await need("scan"); const d = read(z.object({ name: str("Der Name"), locationId: optUid }), fd); const [s] = await db.insert(stocktakes).values(d).returning(); return ok("Inventur gestartet.", `/inventar/inventur/${s.id}`); });
export const stocktakeScan = act(async (fd) => {
  await need("scan"); const id = uid.parse(fd.get("id")), raw = String(fd.get("code") || ""), found: string[] = [], unknown: string[] = [];
  // Mehrere Codes auf einmal: so liefern RFID-Leser einen Massenscan.
  for (const code of raw.split(/[\s,;]+/).filter(Boolean).slice(0, 1000)) { const hit = await findItem(db, code); if (!hit) { unknown.push(code); continue; } await db.insert(stocktakeScans).values({ stocktakeId: id, itemId: hit.item.id, qty: hit.item.quantity }).onConflictDoNothing(); found.push(hit.item.number); }
  if (!found.length) throw new Error(unknown.length === 1 ? `${unknown[0]} kennt Standby nicht.` : "Keiner der Codes ist bekannt.");
  return ok(found.length === 1 ? `${found[0]} ist da.` : `${found.length} Geräte erfasst${unknown.length ? `, ${unknown.length} unbekannt` : ""}.`);
});
export const closeStocktake = act(async (fd) => { await need("scan"); await db.update(stocktakes).set({ closedAt: new Date() }).where(and(eq(stocktakes.id, uid.parse(fd.get("id"))), isNull(stocktakes.closedAt))); return ok("Inventur abgeschlossen."); });
export const logBattery = act(async (fd) => {
  const me = await need("care"), d = read(z.object({ id: uid, capacityPct: int, cycles: int }), fd), pct = d.capacityPct; if (pct == null || pct > 120) throw new Error("Trage die Restkapazität in Prozent ein.");
  await db.insert(batteryLogs).values({ itemId: d.id, capacityPct: pct, cycles: d.cycles }); await db.update(items).set({ capacityPct: pct, ...(d.cycles != null ? { cycles: d.cycles } : {}) }).where(eq(items.id, d.id)); await logChange(db, me, "geraet", d.id, "akku gemessen", { kapazität: pct, zyklen: d.cycles });
  return ok("Messung gespeichert.");
});
export const saveLicense = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), id = String(fd.get("id") || ""), d = read(z.object({ name: str("Der Name"), type: str("Die Art"), installedOn: txt, expiresAt: day, autoRenew: bool, access: txt, notes: txt }), fd), cost = can(me, "werte") ? { costYear: money.parse(fd.get("costYear")) } : {};
  if (id) await db.update(licenses).set({ ...d, ...cost }).where(eq(licenses.id, uid.parse(id))); else await db.insert(licenses).values({ ...d, ...cost });
  return ok("Gespeichert.", "/inventar/lizenzen");
});
export const licenseCancel = act(async (fd) => { await need("inventar.bearbeiten"); const id = uid.parse(fd.get("id")); await db.update(licenses).set({ cancelPlanned: fd.get("on") === "true" }).where(eq(licenses.id, id)); return ok(fd.get("on") === "true" ? "Kündigung vorgemerkt." : "Kündigung verworfen."); });
export const deleteLicense = act(async (fd) => { await need("inventar.bearbeiten"); await db.delete(licenses).where(eq(licenses.id, uid.parse(fd.get("id")))); return ok("Gelöscht.", "/inventar/lizenzen"); });
export const checkModelFirmware = act(async (fd) => { await need("care"); const id = uid.parse(fd.get("id")), [m] = await db.select().from(models).where(eq(models.id, id)), r = await checkFirmware(m); await db.update(models).set(r).where(eq(models.id, id)); return ok(r.firmwareState === "fehler" ? `Prüfung fehlgeschlagen. ${r.firmwareError}` : r.firmwareLatest ? `Neueste Version: ${r.firmwareLatest}` : "Geprüft."); });
export const setModelFirmware = act(async (fd) => { await need("care"); const d = read(z.object({ id: uid, version: str("Die Version", 40), date: day }), fd); await db.update(models).set({ firmwareLatest: d.version, firmwareDate: d.date, firmwareState: "ok", firmwareError: null, firmwareCheckedAt: new Date() }).where(eq(models.id, d.id)); return ok("Version eingetragen."); });
export const setInstalledFirmware = act(async (fd) => { const me = await need("care"), d = read(z.object({ id: uid, version: str("Die Version", 40) }), fd); await db.update(items).set({ firmwareInstalled: d.version }).where(eq(items.id, d.id)); await logChange(db, me, "geraet", d.id, "firmware", { version: d.version }); return ok("Installierte Version gespeichert."); });
export const deleteModel = act(async (fd) => {
  const me = await need("inventar.bearbeiten"), id = uid.parse(fd.get("id"));
  const [i] = await db.select({ id: items.id }).from(items).where(eq(items.modelId, id)).limit(1), [l] = await db.select({ id: projectLines.id }).from(projectLines).where(eq(projectLines.modelId, id)).limit(1);
  if (i || l) throw new Error("Zu diesem Modell gibt es noch Geräte oder Packlisten.");
  await db.delete(models).where(eq(models.id, id)); await logChange(db, me, "modell", id, "gelöscht"); return ok("Gelöscht.", "/inventar/sets");
});
