import { and, asc, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { db, items, modelParts, models, projectLines, projects, repairs, reservations, scanEvents, type Q, type Tx } from "@/db";
import { ACTIVE_STATES, itemState, normNumber, parseScan, type Booking, type ItemState, type ProjectStatus, type ReservationState } from "./domain";
import { addDays, today } from "./format";
import { missingParts } from "./scan-queue";
import { emit, logChange } from "./log";

const active = sql.raw(`('${ACTIVE_STATES.join("','")}')`);
export const blocked = (from: string, to: string, buffer: number) => ({ from: addDays(from, -buffer), to: addDays(to, buffer) });
export const periodSql = (from: string, to: string) => sql<string>`daterange(${from}::date, ${to}::date, '[]')`;

/** Überfällige Geräte gelten so lange als belegt, bis sie wirklich zurück sind. */
const held = sql`(case when ${reservations.state} = 'draussen' then daterange(lower(${reservations.period}), greatest(upper(${reservations.period}), current_date + 1)) else ${reservations.period} end)`;

/** Höchste gleichzeitige Belegung eines Mengenartikels im Zeitraum. */
export function peakUse(rows: { startsOn: string; endsOn: string; qty: number }[], from: string, to: string): number {
  const inside = rows.filter((r) => r.startsOn <= to && r.endsOn >= from);
  return Math.max(0, ...[from, ...inside.map((r) => (r.startsOn < from ? from : r.startsOn))].map((d) => inside.filter((r) => r.startsOn <= d && r.endsOn >= d).reduce((n, r) => n + r.qty, 0)));
}

export type FreeInfo = { total: number; free: number; items: { id: string; number: string; free: number }[]; blockedBy: string[] };
/** Freie Stückzahl je Modell im Zeitraum. Eigene Reservierungen des Projekts zählen als frei. */
export async function availability(q: Q, from: string, to: string, opts: { modelIds?: string[]; projectId?: string; shop?: boolean } = {}): Promise<Map<string, FreeInfo>> {
  if (opts.modelIds && !opts.modelIds.length) return new Map();
  const rows = await q.select({ id: items.id, number: items.number, modelId: items.modelId, quantity: items.quantity, base: items.base, kind: models.kind, buffer: models.bufferDays })
    .from(items).innerJoin(models, eq(models.id, items.modelId)).where(and(isNull(items.archivedAt), opts.shop ? sql`coalesce(${items.shopVisible}, ${models.shopVisible})` : undefined, opts.modelIds ? inArray(items.modelId, opts.modelIds) : undefined)).orderBy(asc(items.number));
  const maxBuffer = Math.max(0, ...rows.map((r) => r.buffer));
  const span = blocked(from, to, maxBuffer);
  const res = await q.select({ itemId: reservations.itemId, qty: sql<number>`${reservations.qty} - ${reservations.returnedQty}`, projectId: reservations.projectId, name: projects.name, lower: sql<string>`lower(${reservations.period})::text`, upper: sql<string>`(upper(${held}) - 1)::text` })
    .from(reservations).innerJoin(projects, eq(projects.id, reservations.projectId))
    .where(and(sql`${reservations.state} in ${active}`, sql`${held} && ${periodSql(span.from, span.to)}`, opts.projectId ? ne(reservations.projectId, opts.projectId) : undefined));
  const out = new Map<string, FreeInfo>();
  for (const r of rows) {
    const e = out.get(r.modelId) ?? { total: 0, free: 0, items: [], blockedBy: [] };
    const b = blocked(from, to, r.buffer);
    const mine = res.filter((x) => x.itemId === r.id && x.lower <= b.to && x.upper >= b.from);
    const usable = r.base === "ok" || r.base === "wrap";
    const free = !usable ? 0 : r.kind === "menge" ? Math.max(0, r.quantity - peakUse(mine.map((m) => ({ startsOn: m.lower, endsOn: m.upper, qty: m.qty })), b.from, b.to)) : mine.length ? 0 : 1;
    e.total += r.quantity; e.free += free; e.items.push({ id: r.id, number: r.number, free });
    for (const m of mine) if (!e.blockedBy.includes(m.name)) e.blockedBy.push(m.name);
    out.set(r.modelId, e);
  }
  return out;
}

const stateFor = (s: ProjectStatus): ReservationState => (s === "anfrage" ? "angefragt" : "reserviert");

/**
 * Bringt die Reservierungen einer Zeile auf die gewünschte Menge.
 * Gibt zurück, wie viele Teile fehlen. Doppelbuchungen verhindert zusätzlich die Datenbank selbst.
 */
export async function fillLine(tx: Tx, lineId: string): Promise<number> {
  const [l] = await tx.select({ line: projectLines, project: projects, model: models }).from(projectLines).innerJoin(projects, eq(projects.id, projectLines.projectId)).innerJoin(models, eq(models.id, projectLines.modelId)).where(eq(projectLines.id, lineId));
  if (!l) return 0;
  const { line, project, model } = l;
  await tx.select({ id: items.id }).from(items).where(eq(items.modelId, model.id)).orderBy(asc(items.id)).for("update");
  const own = await tx.select().from(reservations).where(eq(reservations.lineId, lineId)).orderBy(desc(reservations.state));
  let have = own.reduce((n, r) => n + r.qty, 0);
  if (have > line.qty) {
    for (const r of own.filter((r) => r.state === "angefragt" || r.state === "reserviert")) {
      if (have <= line.qty) break;
      const cut = Math.min(r.qty, have - line.qty);
      if (cut === r.qty) await tx.delete(reservations).where(eq(reservations.id, r.id)); else await tx.update(reservations).set({ qty: r.qty - cut }).where(eq(reservations.id, r.id));
      have -= cut;
    }
    return 0;
  }
  if (have === line.qty) return 0;
  const info = (await availability(tx, project.startsOn, project.endsOn, { modelIds: [model.id], projectId: project.id, shop: project.source === "shop" })).get(model.id);
  const b = blocked(project.startsOn, project.endsOn, model.bufferDays);
  for (const it of info?.items ?? []) {
    if (have >= line.qty) break;
    const mine = own.find((r) => r.itemId === it.id), free = it.free - (mine?.qty ?? 0);
    if (free <= 0) continue;
    const take = Math.min(free, line.qty - have);
    if (mine) await tx.update(reservations).set({ qty: mine.qty + take }).where(eq(reservations.id, mine.id));
    else await tx.insert(reservations).values({ projectId: project.id, lineId, itemId: it.id, qty: take, exclusive: model.kind !== "menge", state: stateFor(project.status), period: periodSql(b.from, b.to), startsOn: project.startsOn, endsOn: project.endsOn } as unknown as typeof reservations.$inferInsert);
    have += take;
  }
  return line.qty - have;
}

/** Setzt die Menge eines Modells. Sets werden in ihre Teile aufgelöst, Zubehör kommt automatisch mit. */
export async function setLine(tx: Tx, projectId: string, modelId: string, qty: number, opts: { add?: boolean; withParts?: boolean } = {}): Promise<void> {
  const [m] = await tx.select().from(models).where(eq(models.id, modelId));
  if (!m) throw new Error("Dieses Modell gibt es nicht mehr.");
  const [old] = await tx.select().from(projectLines).where(and(eq(projectLines.projectId, projectId), eq(projectLines.modelId, modelId)));
  const target = Math.max(0, opts.add ? (old?.qty ?? 0) + qty : qty), delta = target - (old?.qty ?? 0);
  if (m.kind !== "set") {
    if (target === 0) {
      if (old) {
        const out = await tx.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.lineId, old.id), inArray(reservations.state, ["draussen", "gepackt"])));
        if (out.length) throw new Error(`${m.name} ist schon gepackt oder ausgegeben. Nimm es zuerst zurück.`);
        await tx.delete(projectLines).where(eq(projectLines.id, old.id));
      }
    } else {
      const [line] = old ? await tx.update(projectLines).set({ qty: target }).where(eq(projectLines.id, old.id)).returning() : await tx.insert(projectLines).values({ projectId, modelId, qty: target }).returning();
      await fillLine(tx, line.id);
    }
  }
  if (delta > 0 && opts.withParts !== false) {
    const n = m.kind === "set" ? qty : delta;
    for (const p of await tx.select().from(modelParts).where(eq(modelParts.parentId, modelId))) await setLine(tx, projectId, p.childId, p.qty * n, { add: true, withParts: m.kind === "set" ? undefined : false });
  }
}

/** Nach geändertem Zeitraum oder Status: alle noch nicht gepackten Reservierungen neu setzen. */
export async function rebook(tx: Tx, projectId: string): Promise<number> {
  await tx.delete(reservations).where(and(eq(reservations.projectId, projectId), inArray(reservations.state, ["angefragt", "reserviert"])));
  const [p] = await tx.select().from(projects).where(eq(projects.id, projectId));
  const kept = await tx.select({ r: reservations, buffer: models.bufferDays }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).innerJoin(models, eq(models.id, items.modelId)).where(eq(reservations.projectId, projectId));
  for (const { r, buffer } of kept) if (r.state !== "zurueck") { const b = blocked(p.startsOn, p.endsOn, buffer); await tx.update(reservations).set({ period: periodSql(b.from, b.to) as unknown as string, startsOn: p.startsOn, endsOn: p.endsOn }).where(eq(reservations.id, r.id)); }
  let missing = 0;
  if (p.status !== "abgesagt" && p.status !== "fertig") for (const l of await tx.select({ id: projectLines.id }).from(projectLines).where(eq(projectLines.projectId, projectId))) missing += await fillLine(tx, l.id);
  return missing;
}

/** Status der Produktion aus dem Zustand ihrer Teile ableiten. LIVE wird sie erst mit dem letzten Teil. */
export async function syncProject(tx: Tx, projectId: string, who: { id: string; name: string } | null): Promise<ProjectStatus> {
  const [p] = await tx.select().from(projects).where(eq(projects.id, projectId)).for("update");
  if (["anfrage", "abgesagt", "fertig"].includes(p.status)) return p.status;
  const rs = await tx.select({ state: reservations.state, qty: reservations.qty, lineId: reservations.lineId }).from(reservations).where(eq(reservations.projectId, projectId));
  const lines = await tx.select({ id: projectLines.id, qty: projectLines.qty }).from(projectLines).where(eq(projectLines.projectId, projectId));
  const missing = missingParts(lines, rs);
  const n = (s: ReservationState) => rs.filter((r) => r.state === s).length;
  let next: ProjectStatus = "geplant";
  if (rs.length && !missing) {
    if (n("zurueck") === rs.length) next = "zurueck";
    else if (n("draussen") + n("zurueck") === rs.length) next = "live";
    else if (n("gepackt") + n("draussen") === rs.length) next = "bereit";
  }
  if (!missing && p.status === "live" && next !== "zurueck") next = "live";
  if (next !== p.status) {
    await tx.update(projects).set({ status: next }).where(eq(projects.id, projectId));
    await logChange(tx, who, "projekt", projectId, "status", { von: p.status, auf: next });
    await emit(tx, "projekt.status", { projekt: p.number, name: p.name, von: p.status, auf: next });
  }
  return next;
}

export type ItemRow = { item: typeof items.$inferSelect; model: typeof models.$inferSelect };
export async function findItem(q: Q, raw: string): Promise<ItemRow | null> {
  const key = parseScan(raw);
  if (!key) return null;
  const n = normNumber(key);
  const [r] = await q.select({ item: items, model: models }).from(items).innerJoin(models, eq(models.id, items.modelId))
    .where(sql`${items.code} = ${key} or upper(${items.rfid}) = ${key} or regexp_replace(upper(${items.number}), '[^0-9A-Z]', '', 'g') = ${n} or upper(${items.serial}) = ${key}`)
    .orderBy(sql`(${items.code} = ${key}) desc`).limit(1);
  return r ?? null;
}

/** Bestandsprüfung und Ausgabe laufen unter derselben Gerätesperre.
 * Geplante Zeiträume allein schützen nicht vor einer verspäteten Rückgabe. */
export async function issueConflict(tx: Tx, projectId: string, lines: { itemId: string; qty: number }[], shop: boolean) {
  if (!lines.length) return null;
  const ids = [...new Set(lines.map((l) => l.itemId))];
  const locked = await tx.select({ item: items, visible: models.shopVisible }).from(items)
    .innerJoin(models, eq(items.modelId, models.id)).where(inArray(items.id, ids))
    .orderBy(asc(items.id)).for("update", { of: items });
  if (locked.length !== ids.length) return "Ein Gerät ist nicht mehr verfügbar.";
  const other = await tx.select({ itemId: reservations.itemId, qty: reservations.qty, back: reservations.returnedQty })
    .from(reservations).where(and(inArray(reservations.itemId, ids), ne(reservations.projectId, projectId),
      inArray(reservations.state, ["gepackt", "draussen"])));
  for (const { item, visible } of locked) {
    if (item.archivedAt || item.base === "offline") return `${item.number} ist nicht mehr im Einsatz.`;
    if (item.base === "service") return `${item.number} ist im SERVICE und bis zur Freigabe gesperrt.`;
    if (shop && !(item.shopVisible ?? visible)) return `${item.number} ist für den Shop gesperrt.`;
    const occupied = other.filter((r) => r.itemId === item.id).reduce((n, r) => n + r.qty - r.back, 0);
    const requested = lines.filter((r) => r.itemId === item.id).reduce((n, r) => n + r.qty, 0);
    if (occupied + requested > item.quantity) return `${item.number} ist noch für eine andere Produktion gepackt oder draußen.`;
  }
  return null;
}

/** Eine Schnellleihe wird vollständig ausgegeben oder komplett zurückgerollt. */
export async function issueLoan(tx: Tx, p: typeof projects.$inferSelect, hit: ItemRow, qty: number, who: { id: string; name: string }) {
  const { model, item } = hit;
  const wanted = model.kind === "menge" ? qty : 1;
  await setLine(tx, p.id, model.id, wanted, { withParts: false });
  const lines = await tx.select().from(reservations).where(eq(reservations.projectId, p.id));
  const got = lines.reduce((n, r) => n + r.qty, 0);
  if (!wanted || got !== wanted) throw new Error(`${model.name}: Nur ${got} von ${wanted} verfügbar. Es wurde nichts verliehen.`);
  if (model.kind !== "menge" && lines[0].itemId !== item.id) {
    const info = (await availability(tx, p.startsOn, p.endsOn, { modelIds: [model.id], projectId: p.id })).get(model.id);
    if (!info?.items.some((i) => i.id === item.id && i.free)) throw new Error(`${item.number} ist bis dahin nicht frei.`);
    await tx.update(reservations).set({ itemId: item.id }).where(eq(reservations.id, lines[0].id));
    lines[0].itemId = item.id;
  }
  const conflict = await issueConflict(tx, p.id, lines, false);
  if (conflict) throw new Error(conflict);
  await tx.update(reservations).set({ state: "draussen" }).where(eq(reservations.projectId, p.id));
  if (await syncProject(tx, p.id, who) !== "live") throw new Error("Die Leihgabe ist nicht vollständig.");
}

export type ScanMode = "packen" | "ausgabe" | "rueckgabe";
export type ScanResult = { ok: boolean; code: "ok" | "schon" | "unbekannt" | "nicht-auf-liste" | "gesperrt"; message: string; itemId?: string; number?: string; name?: string; swapped?: string; count?: number; project?: ProjectStatus };
const TARGET: Record<ScanMode, ReservationState> = { packen: "gepackt", ausgabe: "draussen", rueckgabe: "zurueck" };

/**
 * Bucht einen Scan. Jeder Scan hat eine eigene Kennung, doppelt gesendete werden nur einmal gebucht.
 * Ein Case bucht seinen Inhalt mit. Ein baugleiches Gerät ersetzt das reservierte.
 */
export async function scan(projectId: string, raw: string, mode: ScanMode, who: { id: string; name: string } | null, o: { eventId?: string; at?: Date; returned?: number; damage?: { title: string; blocks: boolean; charge: boolean } } = {}): Promise<ScanResult> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(projects).where(eq(projects.id, projectId)).for("update");
    if (o.eventId) { const [e] = await tx.select().from(scanEvents).where(eq(scanEvents.id, o.eventId)); if (e) return { ok: true, code: "schon", message: "Schon gebucht." }; }
    if (!p || p.status === "abgesagt" || p.status === "fertig") return { ok: false, code: "gesperrt", message: "Diese Produktion ist nicht mehr aktiv." };
    const hit = await findItem(tx, raw);
    if (!hit) return { ok: false, code: "unbekannt", message: "Diesen Code kennt Standby nicht." };
    const { item, model } = hit, base = { itemId: item.id, number: item.number, name: model.name };
    const target = TARGET[mode], inside = model.kind === "case" ? await tx.select({ id: items.id }).from(items).where(and(eq(items.caseId, item.id), isNull(items.archivedAt))) : [];
    const all = await tx.select({ r: reservations, modelId: items.modelId, number: items.number }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).where(eq(reservations.projectId, projectId)).for("update", { of: reservations });
    let mine = all.filter((a) => a.r.itemId === item.id || inside.some((i) => i.id === a.r.itemId));
    let swapped: string | undefined;
    if (!mine.length && mode !== "rueckgabe") {
      const twin = all.find((a) => a.modelId === item.modelId && (a.r.state === "reserviert" || a.r.state === "angefragt"));
      if (twin && item.base === "ok" && !item.archivedAt && model.kind !== "menge") {
        const free = (await availability(tx, p.startsOn, p.endsOn, { modelIds: [model.id], projectId, shop: p.source === "shop" })).get(model.id)?.items.find((i) => i.id === item.id)?.free;
        if (free) { swapped = twin.number; mine = [{ ...twin, r: { ...twin.r, itemId: item.id } }]; }
      }
    }
    if (!mine.length) return { ok: false, code: "nicht-auf-liste", message: `${model.name} steht nicht auf dieser Packliste.`, ...base };
    const rank: Record<ReservationState, number> = { angefragt: 0, reserviert: 0, gepackt: 1, draussen: 2, zurueck: 3 };
    const todo = mine.filter((m) => (mode === "rueckgabe" ? m.r.state === "draussen" : rank[m.r.state] < rank[target]));
    if (mode !== "rueckgabe" && todo.length) {
      const lines = todo.map(({ r }) => r);
      const check = lines.some((r) => r.itemId === item.id) ? lines : [...lines, { itemId: item.id, qty: 0 }];
      const conflict = await issueConflict(tx, projectId, check, p.source === "shop");
      if (conflict) return { ok: false, code: "gesperrt", message: conflict, ...base };
      if (swapped) await tx.update(reservations).set({ itemId: item.id }).where(eq(reservations.id, mine[0].r.id));
    }
    const now = o.at ?? new Date();
    for (const m of todo) {
      const partial = mode === "rueckgabe" && o.returned != null && !m.r.exclusive;
      const back = partial ? Math.min(m.r.qty, m.r.returnedQty + Math.max(0, o.returned!)) : m.r.qty;
      await tx.update(reservations).set(mode === "rueckgabe" ? { returnedQty: back, state: back >= m.r.qty ? "zurueck" : "draussen", changedAt: now } : { state: target, changedAt: now }).where(eq(reservations.id, m.r.id));
      if (mode === "rueckgabe" && m.r.exclusive) await tx.update(items).set({ base: "wrap", baseNote: null }).where(and(eq(items.id, m.r.itemId), eq(items.base, "ok")));
      if (m.r.itemId !== item.id || !o.damage) await logChange(tx, who, "geraet", m.r.itemId, mode, { projekt: projectId });
    }
    if (o.damage) {
      await tx.insert(repairs).values({ itemId: item.id, projectId, title: o.damage.title, blocks: o.damage.blocks, chargeCustomer: o.damage.charge, reportedBy: who?.name });
      if (o.damage.blocks && model.kind !== "menge") await tx.update(items).set({ base: "service", baseNote: o.damage.title }).where(eq(items.id, item.id));
      await logChange(tx, who, "geraet", item.id, "schaden", { titel: o.damage.title });
      await emit(tx, "schaden.neu", { nummer: item.number, geraet: model.name, titel: o.damage.title });
    }
    await tx.insert(scanEvents).values({ id: o.eventId ?? crypto.randomUUID(), projectId, itemId: item.id, mode, result: todo.length ? "ok" : "schon", userId: who?.id, at: now });
    const project = await syncProject(tx, projectId, who);
    return { ok: true, code: todo.length ? "ok" : "schon", message: todo.length ? (swapped ? `${item.number} ersetzt ${swapped}.` : "Gebucht.") : "Schon gebucht.", swapped, count: todo.reduce((n, m) => n + m.r.qty, 0), project, ...base };
  });
}

/** Alle offenen Buchungen je Gerät, für Statusanzeige und Zeitleiste. */
export async function bookingsByItem(q: Q, opts: { itemIds?: string[]; from?: string } = {}): Promise<Map<string, Booking[]>> {
  if (opts.itemIds && !opts.itemIds.length) return new Map();
  const rows = await q.select({ itemId: reservations.itemId, state: reservations.state, startsOn: reservations.startsOn, endsOn: reservations.endsOn, qty: reservations.qty, returnedQty: reservations.returnedQty, projectId: projects.id, projectName: projects.name })
    .from(reservations).innerJoin(projects, eq(projects.id, reservations.projectId))
    .where(and(sql`${reservations.state} in ${active}`, opts.itemIds ? inArray(reservations.itemId, opts.itemIds) : undefined, opts.from ? gte(reservations.endsOn, opts.from) : undefined)).orderBy(asc(reservations.startsOn));
  const m = new Map<string, Booking[]>();
  for (const { itemId, ...b } of rows) (m.get(itemId) ?? m.set(itemId, []).get(itemId)!).push(b);
  return m;
}
export type FullItem = ItemRow & { state: ItemState; bookings: Booking[] };
export async function loadItems(q: Q, o: { ids?: string[]; archived?: boolean; caseId?: string } = {}): Promise<FullItem[]> {
  if (o.ids && !o.ids.length) return [];
  const rows = await q.select({ item: items, model: models }).from(items).innerJoin(models, eq(models.id, items.modelId))
    .where(and(o.ids ? inArray(items.id, o.ids) : undefined, o.caseId ? eq(items.caseId, o.caseId) : undefined, o.archived ? sql`${items.archivedAt} is not null` : o.ids ? undefined : isNull(items.archivedAt))).orderBy(asc(items.number));
  const b = await bookingsByItem(q, o.ids || o.caseId ? { itemIds: rows.map((r) => r.item.id) } : {});
  const t = today();
  return rows.map((r) => { const bookings = b.get(r.item.id) ?? []; return { ...r, bookings, state: itemState({ base: r.item.base, baseNote: r.item.baseNote, quantity: r.item.quantity, archived: !!r.item.archivedAt, bulk: r.model.kind === "menge" }, bookings, t) }; });
}
