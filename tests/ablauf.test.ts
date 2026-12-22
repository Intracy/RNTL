import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, items, modelParts, models, offers, pool, projectLines, projects, repairs, reservations } from "@/db";
import { availability, fillLine, issueLoan, loadItems, rebook, scan, setLine } from "@/lib/availability";
import { lockOfferProject, withdrawOffers } from "@/lib/offer-status";
import { priceOffer } from "@/lib/pricing";
import { randomCode } from "@/lib/ids";
import { nextNumber, yearNumber } from "@/lib/numbers";

/** Läuft gegen eine echte PostgreSQL-Datenbank, weil sie den Schutz vor Doppelbuchungen mitträgt. */
beforeAll(async () => { await pool.query("drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade"); await migrate(db, { migrationsFolder: "./drizzle" }); });
beforeEach(async () => { await pool.query("truncate reservations, project_lines, projects, repairs, items, model_parts, models, scan_events, audit cascade"); });
afterAll(() => pool.end());
const model = async (name: string, x: Partial<typeof models.$inferInsert> = {}) => (await db.insert(models).values({ name, category: "Kamera", ...x }).returning())[0];
const item = async (modelId: string, number: string, x: Partial<typeof items.$inferInsert> = {}) => (await db.insert(items).values({ modelId, number, code: randomCode(), ...x }).returning())[0];
const project = async (startsOn: string, endsOn: string, x: Partial<typeof projects.$inferInsert> = {}) => (await db.insert(projects).values({ number: randomCode(8), name: `P ${startsOn}`, startsOn, endsOn, ...x }).returning())[0];
const put = (p: string, m: string, q: number, o = {}) => db.transaction((tx) => setLine(tx, p, m, q, o));
const free = async (m: string, a: string, b: string) => (await availability(db, a, b, { modelIds: [m] })).get(m)?.free;
const err = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return ((e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code) as string; } };

describe("Verfügbarkeit", () => {
  it("vergibt jedes Einzelgerät nur einmal im Zeitraum", async () => { const m = await model("FX3"); await item(m.id, "K-001"); await item(m.id, "K-002"); const a = await project("2027-01-08", "2027-01-10"), b = await project("2027-01-10", "2027-01-12"), c = await project("2027-01-11", "2027-01-12"); await put(a.id, m.id, 2); await put(b.id, m.id, 1); expect(await db.select().from(reservations).where(eq(reservations.projectId, b.id))).toHaveLength(0); await put(c.id, m.id, 2); expect(await db.select().from(reservations).where(eq(reservations.projectId, c.id))).toHaveLength(2); });
  it("lässt auch die Datenbank selbst keine Doppelbuchung zu", async () => { const m = await model("FX3"), i = await item(m.id, "K-001"), a = await project("2027-01-08", "2027-01-10"), b = await project("2027-01-09", "2027-01-09"); await put(a.id, m.id, 1); const [l] = await db.insert(projectLines).values({ projectId: b.id, modelId: m.id, qty: 1 }).returning(); expect(await err(db.insert(reservations).values({ projectId: b.id, lineId: l.id, itemId: i.id, period: "[2027-01-09,2027-01-10)", startsOn: "2027-01-09", endsOn: "2027-01-09" }))).toBe("23P01"); });
  it("übersteht gleichzeitige Anfragen ohne Überbuchung", async () => { const m = await model("ATEM"); await item(m.id, "V-001"); await item(m.id, "V-002"); const k = await model("Kabel", { kind: "menge", category: "Kabel" }); await item(k.id, "KB-001", { quantity: 10 }); const ps = await Promise.all(Array.from({ length: 6 }, () => project("2027-02-01", "2027-02-03"))); await Promise.all(ps.map(async (p) => { await put(p.id, m.id, 1); await put(p.id, k.id, 4); })); const [{ n }] = await db.select({ n: sql<number>`sum(${reservations.qty})::int` }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).where(eq(items.modelId, k.id)); expect(n).toBe(10); expect(await db.select().from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).where(eq(items.modelId, m.id))).toHaveLength(2); });
  it("beachtet Puffertage, Wartung und Mengen je Tag", async () => { const m = await model("Licht", { bufferDays: 1 }); const i = await item(m.id, "L-001"); const p = await project("2027-01-08", "2027-01-10"); await put(p.id, m.id, 1); expect(await free(m.id, "2027-01-12", "2027-01-13")).toBe(0); expect(await free(m.id, "2027-01-13", "2027-01-14")).toBe(1); await db.update(items).set({ base: "service" }).where(eq(items.id, i.id)); expect(await free(m.id, "2027-03-01", "2027-03-01")).toBe(0); const k = await model("SDI", { kind: "menge" }); await item(k.id, "KB-1", { quantity: 20 }); const a = await project("2027-04-01", "2027-04-02"), b = await project("2027-04-04", "2027-04-05"); await put(a.id, k.id, 12); await put(b.id, k.id, 15); expect(await free(k.id, "2027-04-01", "2027-04-05")).toBe(5); });
  it("hält überfällige Geräte belegt, bis sie zurück sind", async () => { const m = await model("FX3"); await item(m.id, "K-001"); const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), p = await project(day(-9), day(-5)); await put(p.id, m.id, 1); expect(await free(m.id, day(0), day(1))).toBe(1); await db.update(reservations).set({ state: "draussen" }); expect(await free(m.id, day(0), day(1))).toBe(0); });
  it("bucht nach Terminänderung neu und meldet Fehlendes", async () => { const m = await model("FX3"); await item(m.id, "K-001"); const a = await project("2027-01-08", "2027-01-10"), b = await project("2027-02-08", "2027-02-10"); await put(a.id, m.id, 1); await put(b.id, m.id, 1); await db.update(projects).set({ startsOn: "2027-01-09", endsOn: "2027-01-09" }).where(eq(projects.id, b.id)); expect(await db.transaction((tx) => rebook(tx, b.id))).toBe(1); await db.update(projects).set({ startsOn: "2027-03-09", endsOn: "2027-03-09" }).where(eq(projects.id, b.id)); expect(await db.transaction((tx) => rebook(tx, b.id))).toBe(0); });
  it("löst Sets auf und bringt Zubehör mit", async () => { const cam = await model("FX3"), bat = await model("Akku", { category: "Strom" }), set = await model("Set", { kind: "set" }); await item(cam.id, "K-001"); for (let n = 0; n < 4; n++) await item(bat.id, `S-00${n}`); await db.insert(modelParts).values([{ parentId: cam.id, childId: bat.id, qty: 2 }, { parentId: set.id, childId: cam.id, qty: 1 }]); const p = await project("2027-01-08", "2027-01-08"); await put(p.id, set.id, 1); const l = await db.select().from(projectLines).where(eq(projectLines.projectId, p.id)); expect(l.map((x) => x.qty).sort()).toEqual([1, 2]); expect(await db.transaction((tx) => fillLine(tx, l[0].id))).toBe(0); });
});
describe("Go-Live", () => {
  const setup = async () => { const cam = await model("FX3"), cab = await model("SDI", { kind: "menge", category: "Kabel" }), a = await item(cam.id, "K-001"), b = await item(cam.id, "K-002"), k = await item(cab.id, "KB-020", { quantity: 20 }), p = await project("2027-01-08", "2027-01-10"); await put(p.id, cam.id, 1); await put(p.id, cab.id, 6); return { cam, a, b, k, p }; };
  const status = async (id: string) => (await db.select().from(projects).where(eq(projects.id, id)))[0].status;
  it("wird erst mit dem letzten Teil LIVE und kommt als WRAP zurück", async () => { const { a, k, p } = await setup(); expect((await scan(p.id, a.code, "packen", null)).project).toBe("geplant"); expect((await scan(p.id, "KB020", "packen", null)).project).toBe("bereit"); expect((await scan(p.id, `https://x.example/${a.code}`, "ausgabe", null)).project).toBe("bereit"); expect((await scan(p.id, "KB-020", "ausgabe", null)).project).toBe("live"); expect((await loadItems(db, { ids: [k.id] }))[0].state.counts).toMatchObject({ STANDBY: 14, LIVE: 6 }); await scan(p.id, "K-001", "rueckgabe", null); expect((await loadItems(db, { ids: [a.id] }))[0].state.status).toBe("WRAP"); expect((await scan(p.id, "KB-020", "rueckgabe", null, { returned: 4 })).project).toBe("live"); expect((await scan(p.id, "KB-020", "rueckgabe", null, { returned: 2 })).project).toBe("zurueck"); expect(await status(p.id)).toBe("zurueck"); });
  it("tauscht baugleiche Geräte und lehnt Fremdes ab", async () => { const { b, p } = await setup(); const r = await scan(p.id, "K-002", "packen", null); expect(r).toMatchObject({ ok: true, swapped: "K-001" }); expect((await db.select().from(reservations).where(and(eq(reservations.projectId, p.id), eq(reservations.itemId, b.id)))).length).toBe(1); const o = await item((await model("Fremd")).id, "K-099"); expect((await scan(p.id, o.code, "packen", null)).code).toBe("nicht-auf-liste"); expect((await scan(p.id, "GIBTS-NICHT", "packen", null)).code).toBe("unbekannt"); });
  it("bucht denselben Offline-Scan nur einmal", async () => { const { p } = await setup(), eventId = crypto.randomUUID(); await scan(p.id, "K-001", "ausgabe", null, { eventId }); await scan(p.id, "K-001", "rueckgabe", null); expect((await scan(p.id, "K-001", "ausgabe", null, { eventId })).code).toBe("schon"); const [r] = await db.select().from(reservations).where(and(eq(reservations.projectId, p.id), eq(reservations.exclusive, true))); expect(r.state).toBe("zurueck"); });
  it("sperrt Beschädigtes und bucht Cases mit Inhalt", async () => { const { a, p } = await setup(); await scan(p.id, "K-001", "ausgabe", null); await scan(p.id, "K-001", "rueckgabe", null, { damage: { title: "Kratzer", blocks: true, charge: false } }); expect((await loadItems(db, { ids: [a.id] }))[0].state.status).toBe("SERVICE"); expect(await db.select().from(repairs)).toHaveLength(1); const cm = await model("Case", { kind: "case" }), c = await item(cm.id, "C-001"), lens = await model("GM", { category: "Optik" }); await item(lens.id, "O-001", { caseId: c.id }); const q = await project("2027-05-01", "2027-05-01"); await put(q.id, cm.id, 1); await put(q.id, lens.id, 1); expect(await scan(q.id, c.code, "ausgabe", null)).toMatchObject({ ok: true, count: 2, project: "live" }); });
});
describe("Buchungsgrenzen", () => {
  it("weist das ganze Case zurück, wenn ein Teil nach der Reservierung gesperrt wurde", async () => {
    const box = await item((await model("Case", { kind: "case" })).id, "C-1");
    const camera = await item((await model("FX3")).id, "K-1", { caseId: box.id });
    const p = await project("2027-01-01", "2027-01-02");
    for (const i of [box, camera]) await put(p.id, i.modelId, 1);
    await db.update(items).set({ base: "service" }).where(eq(items.id, camera.id));
    for (const mode of ["packen", "ausgabe"] as const) expect((await scan(p.id, box.code, mode, null)).code).toBe("gesperrt");
    expect((await db.select().from(reservations)).map((r) => r.state)).toEqual(["reserviert", "reserviert"]);
  });

  it("sperrt eine Folgeausgabe bis zur tatsächlichen Rückgabe", async () => {
    const m = await model("FX3"), i = await item(m.id, "K-1");
    const a = await project("2020-01-01", "2020-01-02"), b = await project("2027-04-04", "2027-04-05");
    await put(a.id, m.id, 1); await put(b.id, m.id, 1);
    expect((await scan(a.id, i.code, "ausgabe", null)).ok).toBe(true);
    expect((await scan(b.id, i.code, "ausgabe", null)).code).toBe("gesperrt");
    expect((await scan(a.id, i.code, "rueckgabe", null)).ok).toBe(true);
    await db.update(items).set({ base: "ok" }).where(eq(items.id, i.id));
    expect((await scan(b.id, i.code, "ausgabe", null)).project).toBe("live");
  });

  it("vergibt bei gleichzeitiger Ausgabe ein Einzelgerät nur einmal", async () => {
    const m = await model("FX3"), i = await item(m.id, "K-1");
    const a = await project("2027-01-01", "2027-01-01"), b = await project("2027-02-01", "2027-02-01");
    await put(a.id, m.id, 1); await put(b.id, m.id, 1);
    const results = await Promise.all([a, b].map((p) => scan(p.id, i.code, "ausgabe", null)));
    expect(results.map((r) => r.code).sort()).toEqual(["gesperrt", "ok"]);
  });

  it("rollt eine unvollständige Schnellleihe zurück und erlaubt die verfügbare Menge", async () => {
    const m = await model("SDI", { kind: "menge" }), i = await item(m.id, "KB-1", { quantity: 2 });
    const p = await project("2027-01-01", "2027-01-02", { source: "leihgabe" });
    const loan = (qty: number) => db.transaction((tx) => issueLoan(tx, p, { item: i, model: m }, qty, { id: "test", name: "Test" }));
    await expect(loan(5)).rejects.toThrow("2 von 5");
    expect(await db.select().from(reservations)).toHaveLength(0);
    expect(await db.select().from(projectLines)).toHaveLength(0);
    await loan(2);
    expect((await db.select().from(projects))[0].status).toBe("live");
  });

  it("berücksichtigt die individuelle Shopfreigabe auch bei einer Neubuchung", async () => {
    const m = await model("FX3", { shopVisible: true });
    await item(m.id, "K-1", { shopVisible: false });
    const allowed = await item(m.id, "K-2", { shopVisible: true });
    const p = await project("2027-01-01", "2027-01-02", { source: "shop", status: "anfrage" });
    expect(await free(m.id, p.startsOn, p.endsOn)).toBe(2);
    expect((await availability(db, p.startsOn, p.endsOn, { shop: true })).get(m.id)?.free).toBe(1);
    await put(p.id, m.id, 1);
    await db.update(models).set({ shopVisible: false }).where(eq(models.id, m.id));
    expect(await db.transaction((tx) => rebook(tx, p.id))).toBe(0);
    expect((await db.select().from(reservations))[0].itemId).toBe(allowed.id);
  });

  it("lässt ein zurückgezogenes Angebot auch nach Wiederaufnahme ungültig", async () => {
    const p = await project("2027-01-01", "2027-01-02");
    const snapshot = priceOffer([], [], { startsOn: p.startsOn, endsOn: p.endsOn, vatRate: 19 });
    await db.insert(offers).values({ projectId: p.id, code: randomCode(16), number: "A-1", status: "gesendet", validUntil: p.startsOn, snapshot });
    await db.transaction(async (tx) => {
      await tx.update(projects).set({ status: "abgesagt" }).where(eq(projects.id, p.id));
      await withdrawOffers(tx, p.id);
    });
    await expect(db.transaction((tx) => lockOfferProject(tx, p.id))).rejects.toThrow("nicht mehr offen");
    await db.update(projects).set({ status: "geplant" }).where(eq(projects.id, p.id));
    expect((await db.select().from(offers))[0].status).toBe("storniert");
  });
});

describe("Nummern", () => { it("zählt je Kategorie und Jahr weiter", async () => { const m = await model("FX3"); await item(m.id, "K-009"); await item(m.id, "K-010"); await item(m.id, "ALT-77"); expect(await db.transaction((tx) => nextNumber(tx, "Kamera", "einzel"))).toBe("K-011"); expect(await db.transaction((tx) => nextNumber(tx, "Zubehör", "case"))).toBe("C-001"); const y = new Date().getFullYear(); await project("2027-01-01", "2027-01-01", { number: `P${y}-041` }); expect(await db.transaction((tx) => yearNumber(tx, "P"))).toBe(`P${y}-042`); }); });
