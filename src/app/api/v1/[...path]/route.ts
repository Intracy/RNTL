import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { apiTokens, contacts, db, models, projectLines, projects } from "@/db";
import { json, route } from "@/lib/api";
import { availability, findItem, loadItems, scan, type FullItem } from "@/lib/availability";
import { sha256 } from "@/lib/ids";
import { limit } from "@/lib/rate";

/**
 * Schnittstelle für andere Programme. Anmeldung: Authorization: Bearer rntl_…
 * GET geraete, geraete/{nummer oder code}, projekte, projekte/{nummer}, kontakte, verfuegbarkeit?von=&bis=   POST scan
 */
type Ctx = { params: Promise<{ path: string[] }> };
async function token(req: Request) {
  const t = req.headers.get("authorization")?.match(/^Bearer ((?:rntl|stb)_[\w-]+)$/)?.[1]; if (!t) return null;
  const [r] = await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.hash, sha256(t))).returning(); return r && limit(`api:${r.id}`, 600, 60_000) ? r : null;
}
const item = ({ item: i, model: m, state }: FullItem) => ({ nummer: i.number, code: i.code, hersteller: m.manufacturer, modell: m.name, kategorie: m.category, art: m.kind, seriennummer: i.serial, menge: i.quantity, status: state.status, info: state.info, firmware: { installiert: i.firmwareInstalled, neueste: m.firmwareLatest } });
export const GET = route(async (req, { params }: Ctx) => {
  if (!(await token(req))) return json({ fehler: "Schlüssel fehlt, ist ungültig oder hat zu viele Anfragen gestellt." }, 401);
  const { path: [what, id] } = await params, q = new URL(req.url).searchParams, no = json({ fehler: "Nicht gefunden" }, 404);
  if (what === "geraete") { if (!id) return json({ geraete: (await loadItems(db)).map(item) }); const h = await findItem(db, decodeURIComponent(id)); return h ? json(item((await loadItems(db, { ids: [h.item.id] }))[0])) : no; }
  if (what === "projekte") {
    if (!id) return json({ projekte: (await db.select().from(projects).orderBy(desc(projects.startsOn)).limit(200)).map((p) => ({ nummer: p.number, name: p.name, von: p.startsOn, bis: p.endsOn, ort: p.venue, status: p.status })) });
    const [p] = await db.select().from(projects).where(eq(projects.number, id)); if (!p) return no;
    return json({ nummer: p.number, name: p.name, von: p.startsOn, bis: p.endsOn, ort: p.venue, status: p.status, packliste: await db.select({ modell: models.name, kategorie: models.category, menge: projectLines.qty }).from(projectLines).innerJoin(models, eq(models.id, projectLines.modelId)).where(eq(projectLines.projectId, p.id)) });
  }
  if (what === "kontakte") return json({ kontakte: await db.select({ art: contacts.type, name: contacts.name, person: contacts.person, email: contacts.email, telefon: contacts.phone }).from(contacts).orderBy(asc(contacts.name)) });
  if (what === "verfuegbarkeit") { const d = /^\d{4}-\d\d-\d\d$/, von = q.get("von") ?? "", bis = q.get("bis") ?? ""; if (!d.test(von) || !d.test(bis) || bis < von) return json({ fehler: "von und bis als JJJJ-MM-TT angeben." }, 400); const av = await availability(db, von, bis), ms = await db.select().from(models).where(and(sql`${models.kind} <> 'set'`)); return json({ von, bis, modelle: ms.map((m) => ({ hersteller: m.manufacturer, modell: m.name, kategorie: m.category, frei: av.get(m.id)?.free ?? 0, gesamt: av.get(m.id)?.total ?? 0 })) }); }
  return no;
});
const body = z.object({ projekt: z.string(), code: z.string().max(300), modus: z.enum(["packen", "ausgabe", "rueckgabe"]), kennung: z.string().max(80).optional() });
export const POST = route(async (req, { params }: Ctx) => {
  const t = await token(req); if (!t) return json({ fehler: "Schlüssel fehlt oder ist ungültig." }, 401); if (!t.write) return json({ fehler: "Dieser Schlüssel darf nur lesen." }, 403);
  if ((await params).path[0] !== "scan") return json({ fehler: "Nicht gefunden" }, 404); const d = body.safeParse(await req.json().catch(() => null)); if (!d.success) return json({ fehler: "projekt, code und modus angeben." }, 400);
  const [p] = await db.select().from(projects).where(eq(projects.number, d.data.projekt)); if (!p) return json({ fehler: "Projekt nicht gefunden" }, 404);
  const r = await scan(p.id, d.data.code, d.data.modus, { id: "", name: `Schnittstelle: ${t.name}` }, { eventId: d.data.kennung }); return json({ ok: r.ok, ergebnis: r.code, meldung: r.message, nummer: r.number, projektstatus: r.project }, r.ok ? 200 : 409);
});
