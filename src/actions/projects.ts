"use server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { contacts, crew, db, extras, handovers, items, models, offers, projectLines, projects, reservations, subrentals, tasks, templates, vehicleBookings, type Tx } from "@/db";
import { act, ok, read } from "@/lib/action";
import { aiReady, suggestByRules, suggestList } from "@/lib/ai";
import { availability, findItem, rebook, scan, setLine, syncProject, type ScanMode } from "@/lib/availability";
import { catOrder } from "@/lib/domain";
import { storeSignature } from "@/lib/files";
import { addDays, dLong, eur, plural, today } from "@/lib/format";
import { randomCode, secret } from "@/lib/ids";
import { diff, emit, logChange, queueMail } from "@/lib/log";
import { yearNumber } from "@/lib/numbers";
import { quote } from "@/lib/offer";
import { can, need } from "@/lib/session";
import { createContact, createInvoiceDraft, invoiceState } from "@/lib/sevdesk";
import { baseUrl, loadSettings } from "@/lib/settings";
import { day, int, money, num, opt, optUid, reqDay, str, txt, uid, z } from "@/lib/zod";

const shape = z.object({ name: str("Der Name der Produktion"), contactId: optUid, parentId: optUid, venue: txt, startsOn: reqDay("Der Beginn"), endsOn: reqDay("Das Ende"), notes: txt, purpose: txt });
const missingText = (n: number) => (n ? ` ${plural(n, "Teil fehlt", "Teile fehlen")} in diesem Zeitraum.` : "");

export const createProject = act(async (fd) => {
  const me = await need("projekte.bearbeiten"), d = read(shape, fd), hold = fd.get("mode") === "anfrage", templateId = String(fd.get("templateId") || ""), copyId = String(fd.get("copyId") || "");
  const id = await db.transaction(async (tx) => {
    const [p] = await tx.insert(projects).values({ ...d, number: await yearNumber(tx, "P"), status: hold ? "anfrage" : "geplant", createdBy: me.id }).returning();
    if (templateId) { const [t] = await tx.select().from(templates).where(eq(templates.id, uid.parse(templateId))); for (const l of t?.lines ?? []) await setLine(tx, p.id, l.modelId, l.qty, { add: true, withParts: false }); }
    if (copyId) for (const l of await tx.select().from(projectLines).where(eq(projectLines.projectId, uid.parse(copyId)))) await setLine(tx, p.id, l.modelId, l.qty, { withParts: false });
    // Vom Inventar aus ausgewählte Geräte kommen direkt mit auf die Liste, wenn möglich genau diese Exemplare.
    const picked = fd.getAll("item").map((i) => uid.parse(i));
    if (picked.length) {
      const its = await tx.select({ id: items.id, modelId: items.modelId, quantity: items.quantity, kind: models.kind }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(inArray(items.id, picked));
      for (const modelId of new Set(its.map((i) => i.modelId))) { const own = its.filter((i) => i.modelId === modelId); await setLine(tx, p.id, modelId, own[0].kind === "menge" ? own.reduce((n, i) => n + i.quantity, 0) : own.length, { add: true }); }
      for (const it of its.filter((i) => i.kind !== "menge")) {
        const rs = await tx.select({ id: reservations.id, itemId: reservations.itemId, modelId: items.modelId }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).where(eq(reservations.projectId, p.id));
        if (rs.some((r) => r.itemId === it.id)) continue;
        const swap = rs.find((r) => r.modelId === it.modelId && !picked.includes(r.itemId)), free = (await availability(tx, p.startsOn, p.endsOn, { modelIds: [it.modelId], projectId: p.id })).get(it.modelId)?.items.find((x) => x.id === it.id)?.free;
        if (swap && free) await tx.update(reservations).set({ itemId: it.id }).where(eq(reservations.id, swap.id));
      }
    }
    await logChange(tx, me, "projekt", p.id, "angelegt", { name: p.name });
    return p.id;
  });
  return ok("Neue Produktion angelegt.", fd.get("next") === "briefing" ? `/projekte/${id}/briefing` : `/projekte/${id}`);
});
export const updateProject = act(async (fd) => {
  const me = await need("projekte.bearbeiten"), id = uid.parse(fd.get("id")), d = read(shape, fd);
  if (d.parentId === id) throw new Error("Eine Produktion kann nicht zu sich selbst gehören.");
  const missing = await db.transaction(async (tx) => {
    const [old] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    await tx.update(projects).set(d).where(eq(projects.id, id));
    await logChange(tx, me, "projekt", id, "geändert", diff(old as Record<string, unknown>, d));
    return old.startsOn !== d.startsOn || old.endsOn !== d.endsOn ? rebook(tx, id) : 0;
  });
  return ok(`Gespeichert.${missingText(missing)}`);
});
/** Anfrage fest reservieren, absagen, abschließen oder wieder öffnen. */
export const setProjectStatus = act(async (fd) => {
  const me = await need("projekte.bearbeiten"), id = uid.parse(fd.get("id")), to = z.enum(["geplant", "abgesagt", "fertig"]).parse(fd.get("to"));
  const msg = await db.transaction(async (tx) => {
    const [p] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
    const rs = await tx.select({ r: reservations, base: items.base }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).where(eq(reservations.projectId, id));
    if (to !== "geplant" && rs.some((x) => x.r.state === "draussen")) throw new Error("Es sind noch Geräte draußen. Nimm sie zuerst zurück.");
    if (to === "abgesagt") { await tx.delete(reservations).where(and(eq(reservations.projectId, id), inArray(reservations.state, ["angefragt", "reserviert", "gepackt"]))); await tx.update(projects).set({ status: to, holdUntil: null }).where(eq(projects.id, id)); }
    if (to === "fertig") { if (rs.some((x) => x.base === "wrap")) throw new Error("Einige Geräte sind noch nicht geprüft. Erledige das zuerst unter Care."); await tx.update(projects).set({ status: to }).where(eq(projects.id, id)); }
    let missing = 0;
    if (to === "geplant") { await tx.update(projects).set({ status: to, holdUntil: null }).where(eq(projects.id, id)); missing = await rebook(tx, id); await syncProject(tx, id, me); }
    await logChange(tx, me, "projekt", id, "status", { von: p.status, auf: to }); await emit(tx, "projekt.status", { projekt: p.number, name: p.name, von: p.status, auf: to });
    return to === "geplant" ? `Fest reserviert.${missingText(missing)}` : to === "fertig" ? "Alle Geräte wieder an Bord." : "Abgesagt, die Geräte sind wieder frei.";
  });
  return ok(msg);
});
export const deleteProject = act(async (fd) => {
  const me = await need("projekte.bearbeiten"), id = uid.parse(fd.get("id"));
  const [o] = await db.select({ id: offers.id }).from(offers).where(and(eq(offers.projectId, id), eq(offers.status, "angenommen"))), [r] = await db.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.projectId, id), inArray(reservations.state, ["draussen", "zurueck"])));
  if (o || r) throw new Error("Diese Produktion hat schon ein angenommenes Angebot oder ausgegebene Geräte. Sage sie ab, statt sie zu löschen.");
  await db.delete(projects).where(eq(projects.id, id)); await logChange(db, me, "projekt", id, "gelöscht"); return ok("Gelöscht.", "/projekte");
});

/* ── Packliste ── */
export const changeLine = act(async (fd) => {
  await need("projekte.bearbeiten"); const id = uid.parse(fd.get("projectId")), modelId = uid.parse(fd.get("modelId")), qty = z.coerce.number().int().min(-999).max(999).parse(fd.get("qty"));
  const missing = await db.transaction(async (tx) => {
    await setLine(tx, id, modelId, qty, { add: fd.get("add") === "true" }); await syncProject(tx, id, null);
    const [x] = await tx.select({ want: projectLines.qty, got: sql<number>`coalesce((select sum(r.qty) from reservations r where r.line_id = project_lines.id), 0)::int` }).from(projectLines).where(and(eq(projectLines.projectId, id), eq(projectLines.modelId, modelId)));
    return x ? x.want - x.got : 0;
  });
  return ok(missing ? `Nur teilweise frei.${missingText(missing)}` : "Packliste geändert.");
});
export const linePrice = act(async (fd) => { await need("angebote"); await db.update(projectLines).set({ dayPrice: money.parse(fd.get("dayPrice")), note: txt.parse(fd.get("note")) }).where(eq(projectLines.id, uid.parse(fd.get("id")))); return ok("Preis gespeichert."); });
export const retryLines = act(async (fd) => { await need("projekte.bearbeiten"); const id = uid.parse(fd.get("id")); const m = await db.transaction((tx) => rebook(tx, id)); return ok(m ? missingText(m).trim() : "Alles reserviert."); });
export const addByScan = act(async (fd) => {
  await need("projekte.bearbeiten"); const hit = await findItem(db, String(fd.get("code") || "")); if (!hit) throw new Error("Diesen Code kennt Standby nicht.");
  const id = uid.parse(fd.get("projectId")); await db.transaction((tx) => setLine(tx, id, hit.model.id, hit.model.kind === "menge" ? hit.item.quantity : 1, { add: true, withParts: false })); return ok(`${hit.model.name} steht auf der Liste.`);
});
export const saveTemplate = act(async (fd) => { await need("projekte.bearbeiten"); const id = uid.parse(fd.get("id")), name = str("Der Name der Vorlage").parse(fd.get("name")), lines = await db.select({ modelId: projectLines.modelId, qty: projectLines.qty }).from(projectLines).where(eq(projectLines.projectId, id)); if (!lines.length) throw new Error("Die Packliste ist noch leer."); await db.insert(templates).values({ name, lines }); return ok("Als Vorlage gespeichert."); });
export const applyTemplate = act(async (fd) => { await need("projekte.bearbeiten"); const id = uid.parse(fd.get("id")), [t] = await db.select().from(templates).where(eq(templates.id, uid.parse(fd.get("templateId")))); if (!t) throw new Error("Wähle eine Vorlage."); await db.transaction(async (tx) => { for (const l of t.lines) await setLine(tx, id, l.modelId, l.qty, { add: true, withParts: false }); }); return ok(`Vorlage „${t.name}“ geladen.`); });
export const deleteTemplate = act(async (fd) => { await need("projekte.bearbeiten"); await db.delete(templates).where(eq(templates.id, uid.parse(fd.get("id")))); return ok("Vorlage gelöscht."); });
export const suggest = act(async (fd) => {
  await need("projekte.bearbeiten"); const id = uid.parse(fd.get("id")), text = str("Der Text", 20000).parse(fd.get("text")), [p] = await db.select().from(projects).where(eq(projects.id, id));
  const av = await availability(db, p.startsOn, p.endsOn, { projectId: id }), ms = (await db.select().from(models).where(sql`${models.kind} <> 'set'`)).sort((a, b) => catOrder(a.category) - catOrder(b.category));
  const stock = ms.map((m) => ({ id: m.id, name: `${m.manufacturer} ${m.name}`.trim(), category: m.category, free: av.get(m.id)?.free ?? 0 })).filter((s) => s.free > 0);
  const s = aiReady() ? await suggestList(text, stock) : suggestByRules(text, stock);
  const rows = s.vorschlag.flatMap((v) => { const m = stock.find((x) => x.id === v.id); return m ? [{ ...v, menge: Math.max(1, Math.min(Math.round(v.menge), m.free)), name: m.name, category: m.category }] : []; });
  return ok(undefined, undefined, { erkannt: s.erkannt, rows, fehlt: s.fehlt, ki: aiReady() });
});
export const takeSuggestion = act(async (fd) => { await need("projekte.bearbeiten"); const id = uid.parse(fd.get("id")); const picks = fd.getAll("pick").map((p) => String(p).split(":")); if (!picks.length) throw new Error("Wähle mindestens ein Teil."); await db.transaction(async (tx) => { for (const [m, q] of picks) await setLine(tx, id, uid.parse(m), Math.max(1, Number(q) || 1), { add: true, withParts: false }); }); return ok("Auf die Packliste gesetzt.", `/projekte/${id}`); });

/* ── Aufgaben, Leistungen, Zumietung, Crew, Fahrzeuge ── */
export const addTask = act(async (fd) => { await need("projekte.bearbeiten"); const d = read(z.object({ projectId: optUid, title: str("Die Aufgabe"), dueOn: day, assignee: opt }), fd); await db.insert(tasks).values(d); return ok("Aufgabe angelegt."); });
export const toggleTask = act(async (fd) => { await need("scan"); const id = uid.parse(fd.get("id")); await db.update(tasks).set({ doneAt: sql`case when ${tasks.doneAt} is null then now() else null end` }).where(eq(tasks.id, id)); return ok("Gespeichert."); });
export const addExtra = act(async (fd) => { await need("angebote"); const d = read(z.object({ projectId: uid, title: str("Die Leistung"), qty: num, unit: txt, price: money, cost: money }), fd); if (d.price == null) throw new Error("Der Preis fehlt."); await db.insert(extras).values({ ...d, qty: d.qty || 1, unit: d.unit || "Tag", price: d.price, cost: d.cost ?? 0 }); return ok("Leistung ergänzt."); });
export const addSubrental = act(async (fd) => { await need("projekte.bearbeiten"); const d = read(z.object({ projectId: uid, supplierId: optUid, title: str("Das Gerät"), qty: int, cost: money, returnBy: day }), fd); await db.insert(subrentals).values({ ...d, qty: d.qty || 1, cost: d.cost ?? 0 }); return ok("Zumietung vermerkt."); });
export const subrentalState = act(async (fd) => { await need("projekte.bearbeiten"); await db.update(subrentals).set({ state: z.enum(["angefragt", "bestellt", "da", "zurück"]).parse(fd.get("state")) }).where(eq(subrentals.id, uid.parse(fd.get("id")))); return ok("Gespeichert."); });
export const addCrew = act(async (fd) => {
  const me = await need("crew"), d = read(z.object({ projectId: uid, userId: opt, name: txt, email: txt, role: str("Die Aufgabe im Team"), startsOn: day, endsOn: day, rate: money }), fd);
  const { user } = await import("@/db"); const [u] = d.userId ? await db.select().from(user).where(eq(user.id, d.userId)) : [], [p] = await db.select().from(projects).where(eq(projects.id, d.projectId)), name = u?.name ?? d.name, email = u?.email ?? d.email;
  if (!name) throw new Error("Wähle eine Person oder trage einen Namen ein.");
  const token = secret(18), s = await loadSettings(), ask = fd.get("ask") === "on";
  await db.insert(crew).values({ projectId: d.projectId, userId: u?.id ?? null, name, email, role: d.role, startsOn: d.startsOn ?? p.startsOn, endsOn: d.endsOn ?? p.endsOn, rate: d.rate ?? 0, token, state: ask ? "angefragt" : "geplant" });
  if (ask) await queueMail(db, email, `Hast du Zeit? ${p.name}`, `Hallo ${name.split(" ")[0]},\n\nwir suchen für „${p.name}“ noch Unterstützung als ${d.role}, vom ${dLong(d.startsOn ?? p.startsOn)} bis ${dLong(d.endsOn ?? p.endsOn)}.\n\nHier kannst du mit einem Klick zu- oder absagen:\n${baseUrl(s)}/team/${token}\n\nViele Grüße\n${me.name}`);
  return ok(ask ? "Anfrage ist im Postausgang." : "Eingeplant.");
});
export const bookVehicle = act(async (fd) => {
  await need("crew"); const d = read(z.object({ projectId: uid, vehicleId: uid, driver: txt }), fd), [p] = await db.select().from(projects).where(eq(projects.id, d.projectId));
  const [clash] = await db.select({ name: projects.name }).from(vehicleBookings).innerJoin(projects, eq(projects.id, vehicleBookings.projectId)).where(and(eq(vehicleBookings.vehicleId, d.vehicleId), sql`${vehicleBookings.startsOn} <= ${p.endsOn} and ${vehicleBookings.endsOn} >= ${p.startsOn}`));
  if (clash) throw new Error(`Das Fahrzeug ist schon für „${clash.name}“ gebucht.`);
  await db.insert(vehicleBookings).values({ ...d, startsOn: p.startsOn, endsOn: p.endsOn }); return ok("Fahrzeug gebucht.");
});
const DETAILS = { extra: [extras, "angebote"], zumietung: [subrentals, "projekte.bearbeiten"], crew: [crew, "crew"], fahrzeug: [vehicleBookings, "crew"], aufgabe: [tasks, "projekte.bearbeiten"] } as const;
export const removeDetail = act(async (fd) => { const [t, right] = DETAILS[z.enum(["extra", "zumietung", "crew", "fahrzeug", "aufgabe"]).parse(fd.get("kind"))]; await need(right); await db.delete(t).where(eq(t.id, uid.parse(fd.get("id")))); return ok("Entfernt."); });

/* ── Scannen und Übergabe ── */
export const scanAction = act(async (fd) => {
  const me = await need("scan"), projectId = uid.parse(fd.get("projectId")), mode = z.enum(["packen", "ausgabe", "rueckgabe"]).parse(fd.get("mode")) as ScanMode;
  if (!can(me, "projekte.sehen") && !(await db.select({ id: crew.id }).from(crew).where(and(eq(crew.projectId, projectId), eq(crew.userId, me.id)))).length) throw new Error("Du bist für diese Produktion nicht eingeteilt.");
  const title = String(fd.get("damage") || "").trim(), returned = fd.get("returned");
  const r = await scan(projectId, String(fd.get("code") || ""), mode, me, { eventId: String(fd.get("eventId") || "") || undefined, returned: returned == null || returned === "" ? undefined : Number(returned), damage: title ? { title, blocks: fd.get("blocks") === "on", charge: fd.get("charge") === "on" } : undefined });
  return r.ok ? ok(r.message, undefined, r) : { ok: false, error: r.message };
});
export const saveHandover = act(async (fd) => {
  const me = await need("scan"), d = read(z.object({ projectId: uid, direction: z.enum(["ausgabe", "rueckgabe"]), name: str("Der Name"), note: txt, signature: z.string() }), fd);
  const f = await storeSignature(db, d.signature, "projekt", d.projectId); await db.insert(handovers).values({ projectId: d.projectId, direction: d.direction, name: d.name, note: d.note, signatureFileId: f.id });
  await logChange(db, me, "projekt", d.projectId, d.direction === "ausgabe" ? "übergeben" : "zurückgenommen", { an: d.name }); return ok("Protokoll gespeichert.");
});
export const guestLink = act(async (fd) => { await need("projekte.bearbeiten"); const id = uid.parse(fd.get("id")); await db.update(projects).set({ guestCode: fd.get("off") === "true" ? null : secret(12) }).where(eq(projects.id, id)); return ok(fd.get("off") === "true" ? "Der Gastlink ist ungültig." : "Gastlink erstellt. Er gilt bis zum Tag nach der Rückgabe."); });

/* ── Angebote und Rechnung ── */
export const projectDiscount = act(async (fd) => { await need("angebote"); const id = uid.parse(fd.get("id")), pct = int.parse(fd.get("discountPct")) ?? 0; if (pct > 100) throw new Error("Mehr als 100 Prozent Nachlass gehen nicht."); const prices: Record<string, number> = {}; for (const [k, v] of fd.entries()) if (k.startsWith("cat:")) { const m = money.parse(v); if (m != null) prices[k.slice(4)] = m; } await db.update(projects).set({ discountPct: pct, categoryPrices: prices }).where(eq(projects.id, id)); return ok("Preise gespeichert."); });
export const createOffer = act(async (fd) => {
  const me = await need("angebote"), d = read(z.object({ projectId: uid, detail: z.enum(["einzeln", "kategorien", "gesamt"]), validUntil: day, intro: txt, flatNet: money }), fd);
  const id = await db.transaction(async (tx) => {
    const q = await quote(tx, d.projectId, d.flatNet); if (!q.snapshot.lines.length && !q.snapshot.extras.length) throw new Error("Die Packliste ist leer. Setze zuerst Technik oder Leistungen darauf.");
    await tx.update(offers).set({ status: "ersetzt" }).where(and(eq(offers.projectId, d.projectId), inArray(offers.status, ["entwurf", "gesendet"])));
    const [o] = await tx.insert(offers).values({ projectId: d.projectId, number: await yearNumber(tx, "A"), code: randomCode(16), detail: d.detail, validUntil: d.validUntil ?? addDays(today(), q.settings.offerDays), intro: d.intro || q.settings.offerIntro, flatNet: d.flatNet, snapshot: q.snapshot }).returning();
    await logChange(tx, me, "angebot", o.id, "erstellt", { nummer: o.number, netto: o.snapshot.net }); return o.id;
  });
  return ok("Angebot erstellt.", `/projekte/${d.projectId}/angebot?a=${id}`);
});
export const sendOffer = act(async (fd) => {
  const me = await need("angebote"), id = uid.parse(fd.get("id")), [r] = await db.select({ o: offers, p: projects, c: contacts }).from(offers).innerJoin(projects, eq(projects.id, offers.projectId)).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(offers.id, id)), s = await loadSettings();
  await db.update(offers).set({ status: r.o.status === "entwurf" ? "gesendet" : r.o.status, sentAt: new Date() }).where(eq(offers.id, id));
  await logChange(db, me, "angebot", id, "gesendet");
  if (!r.c?.email) return ok("Als gesendet vermerkt. Beim Kunden ist keine E-Mail-Adresse hinterlegt, schicke den Link selbst.");
  await queueMail(db, r.c.email, `Angebot ${r.o.number}: ${r.p.name}`, `Guten Tag${r.c.person ? ` ${r.c.person}` : ""},\n\nhier ist das Angebot für „${r.p.name}“ über ${eur(r.o.snapshot.gross)} inklusive Mehrwertsteuer:\n${baseUrl(s)}/a/${r.o.code}\n\nAuf der Seite kann es direkt angenommen werden. Es gilt bis ${dLong(r.o.validUntil)}.\n\nViele Grüße\n${s.owner || me.name}\n${s.company}`);
  return ok("Das Angebot ist im Postausgang.");
});
export const invoiceToSevdesk = act(async (fd) => {
  const me = await need("angebote"), id = uid.parse(fd.get("id")), [r] = await db.select({ o: offers, p: projects, c: contacts }).from(offers).innerJoin(projects, eq(projects.id, offers.projectId)).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(offers.id, id)), s = await loadSettings();
  if (r.o.sevdeskInvoiceId) throw new Error("Zu diesem Angebot gibt es in sevdesk schon einen Entwurf."); if (!r.c) throw new Error("Ordne der Produktion zuerst einen Kunden zu.");
  let contactId = r.c.sevdeskId; if (!contactId) { contactId = await createContact(r.c.name, r.c.person); await db.update(contacts).set({ sevdeskId: contactId }).where(eq(contacts.id, r.c.id)); }
  const inv = await createInvoiceDraft({ contactId, title: r.p.name, from: r.p.startsOn, to: r.p.endsOn, address: [r.c.name, r.c.person, r.c.address].filter(Boolean).join("\n"), taxRule: s.sevdeskTaxRule, snapshot: r.o.snapshot, flat: r.o.detail !== "einzeln" || r.o.flatNet != null });
  await db.update(offers).set({ sevdeskInvoiceId: String(inv), invoiceStatus: "Entwurf" }).where(eq(offers.id, id)); await logChange(db, me, "angebot", id, "rechnungsentwurf", { sevdesk: inv });
  return ok("Der Rechnungsentwurf liegt in sevdesk. Prüfe und verschicke ihn dort.");
});
export const refreshInvoice = act(async (fd) => { await need("angebote"); const id = uid.parse(fd.get("id")), [o] = await db.select().from(offers).where(eq(offers.id, id)); if (!o.sevdeskInvoiceId) throw new Error("Es gibt noch keinen Entwurf."); const st = await invoiceState(o.sevdeskInvoiceId); await db.update(offers).set({ invoiceStatus: st, ...(st === "Bezahlt" && !o.paidAt ? { paidAt: new Date() } : {}) }).where(eq(offers.id, id)); return ok(`sevdesk: ${st}`); });

/* ── Leihgaben und Mietanfragen ── */
export const quickLoan = act(async (fd) => {
  const me = await need("projekte.bearbeiten"), d = read(z.object({ contactId: optUid, name: txt, code: str("Das Gerät"), qty: int, endsOn: reqDay("Der Rückgabetag") }), fd), hit = await findItem(db, d.code); if (!hit) throw new Error("Dieses Gerät gibt es nicht. Gib die Inventarnummer ein, zum Beispiel K-002.");
  await db.transaction(async (tx: Tx) => {
    let cId = d.contactId; if (!cId) { const [c] = await tx.insert(contacts).values({ name: str("Der Name").parse(d.name), type: "freelancer" }).returning(); cId = c.id; } const [c] = await tx.select().from(contacts).where(eq(contacts.id, cId));
    const [p] = await tx.insert(projects).values({ number: await yearNumber(tx, "P"), name: `Leihgabe an ${c.name}`, contactId: cId, startsOn: today(), endsOn: d.endsOn, source: "leihgabe", createdBy: me.id }).returning(); await setLine(tx, p.id, hit.model.id, hit.model.kind === "menge" ? d.qty || 1 : 1, { withParts: false });
    const [r] = await tx.select().from(reservations).where(eq(reservations.projectId, p.id)); if (!r) throw new Error(`${hit.model.name} ist bis dahin nicht frei.`);
    if (hit.model.kind !== "menge" && r.itemId !== hit.item.id) { const av = (await availability(tx, p.startsOn, p.endsOn, { modelIds: [hit.model.id], projectId: p.id })).get(hit.model.id)?.items.find((i) => i.id === hit.item.id); if (!av?.free) throw new Error(`${hit.item.number} ist bis dahin nicht frei.`); await tx.update(reservations).set({ itemId: hit.item.id }).where(eq(reservations.id, r.id)); }
    await tx.update(reservations).set({ state: "draussen" }).where(eq(reservations.projectId, p.id)); await syncProject(tx, p.id, me); await logChange(tx, me, "geraet", hit.item.id, "verliehen", { an: c.name, bis: d.endsOn });
  });
  return ok("Verliehen. Standby erinnert an die Rückgabe.");
});
export const remindLoan = act(async (fd) => {
  const me = await need("projekte.bearbeiten"), id = uid.parse(fd.get("id")), [r] = await db.select({ p: projects, c: contacts }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(projects.id, id)); if (!r.c?.email) throw new Error("Für diesen Kontakt ist keine E-Mail-Adresse hinterlegt.");
  const things = await db.select({ name: models.name, qty: reservations.qty }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).innerJoin(models, eq(models.id, items.modelId)).where(and(eq(reservations.projectId, id), eq(reservations.state, "draussen")));
  await queueMail(db, r.c.email, "Kleine Erinnerung an die Rückgabe", `Hallo ${r.c.person || r.c.name},\n\nbei dir liegt noch Technik von mir:\n${things.map((t) => `- ${t.qty} × ${t.name}`).join("\n")}\n\nVerabredet war die Rückgabe am ${dLong(r.p.endsOn)}. Magst du dich kurz melden, wann es passt?\n\nViele Grüße\n${me.name}`); await db.update(projects).set({ remindedAt: new Date() }).where(eq(projects.id, id)); return ok("Die Erinnerung ist im Postausgang.");
});
export const answerRequest = act(async (fd) => {
  const me = await need("kontakte"), id = uid.parse(fd.get("id")), yes = fd.get("yes") === "true", note = txt.parse(fd.get("note")), s = await loadSettings(), [r] = await db.select({ p: projects, c: contacts }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(projects.id, id));
  if (r.p.status !== "anfrage") throw new Error("Diese Anfrage ist schon beantwortet.");
  if (!yes) { await db.transaction(async (tx) => { await tx.delete(reservations).where(eq(reservations.projectId, id)); await tx.update(projects).set({ status: "abgesagt", holdUntil: null }).where(eq(projects.id, id)); await logChange(tx, me, "projekt", id, "abgelehnt"); await queueMail(tx, r.c?.email ?? "", `Deine Anfrage: ${r.p.name}`, `Guten Tag${r.c?.person ? ` ${r.c.person}` : ""},\n\nleider klappt es dieses Mal nicht.${note ? `\n\n${note}` : ""}\n\nViele Grüße\n${s.company}`); }); return ok("Abgelehnt. Die Geräte sind wieder frei."); }
  if (!can(me, "angebote")) throw new Error("Zum Annehmen brauchst du das Recht für Angebote.");
  const o = await db.transaction(async (tx) => {
    const q = await quote(tx, id); await tx.update(projects).set({ holdUntil: new Date(Date.now() + s.offerDays * 864e5) }).where(eq(projects.id, id));
    const [o] = await tx.insert(offers).values({ projectId: id, number: await yearNumber(tx, "A"), code: randomCode(16), validUntil: addDays(today(), s.offerDays), intro: note || s.offerIntro, snapshot: q.snapshot, status: "gesendet", sentAt: new Date() }).returning(); await logChange(tx, me, "projekt", id, "zugesagt", { angebot: o.number });
    await queueMail(tx, r.c?.email ?? "", `Zusage und Angebot ${o.number}`, `Guten Tag${r.c?.person ? ` ${r.c.person}` : ""},\n\ndie gewünschte Technik ist frei. Hier ist das Angebot über ${eur(o.snapshot.gross)} inklusive Mehrwertsteuer, samt Mietbedingungen:\n${baseUrl(s)}/a/${o.code}\n\nMit der Annahme ist alles fest reserviert.\n\nViele Grüße\n${s.company}`); return o;
  });
  return ok("Zugesagt. Das Angebot ist im Postausgang.", `/projekte/${id}/angebot?a=${o.id}`);
});
