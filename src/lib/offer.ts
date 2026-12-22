import { and, asc, eq } from "drizzle-orm";
import { contacts, crew, extras, items, models, projectLines, projects, reservations, subrentals, type Q } from "@/db";
import { loadSettings } from "./settings";
import { priceOffer, rentalDays } from "./pricing";

/** Rechnet den aktuellen Stand eines Projekts in Preise um, samt Kosten und Marge. */
export async function quote(q: Q, projectId: string, flatNet?: number | null) {
  const [p] = await q.select({ project: projects, contact: contacts }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(projects.id, projectId));
  const s = await loadSettings(q);
  const lines = await q.select({ line: projectLines, model: models }).from(projectLines).innerJoin(models, eq(models.id, projectLines.modelId)).where(eq(projectLines.projectId, projectId)).orderBy(asc(models.name));
  const own = await q.select({ modelId: items.modelId, dayPrice: items.dayPrice }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).where(eq(reservations.projectId, projectId));
  const ex = await q.select().from(extras).where(eq(extras.projectId, projectId)), sub = await q.select().from(subrentals).where(eq(subrentals.projectId, projectId)), cr = await q.select().from(crew).where(and(eq(crew.projectId, projectId)));
  const snapshot = priceOffer(lines.map(({ line, model }) => ({ category: model.category, title: [model.manufacturer, model.name].filter(Boolean).join(" "), qty: line.qty, dayPrice: line.dayPrice ?? own.find((o) => o.modelId === model.id && o.dayPrice != null)?.dayPrice ?? model.dayPrice ?? 0, weekPrice: line.dayPrice == null ? model.weekPrice : null, deposit: model.deposit })), ex,
    { startsOn: p.project.startsOn, endsOn: p.project.endsOn, vatRate: s.vatRate, scale: s.scale, discountPct: p.project.discountPct || p.contact?.discountPct || 0, depositPct: p.contact?.depositPct ?? 100, categoryPrices: p.project.categoryPrices, flatNet });
  const cost = sub.reduce((n, x) => n + x.cost * x.qty, 0) + cr.filter((c) => c.state !== "abgesagt").reduce((n, c) => n + c.rate * rentalDays(c.startsOn, c.endsOn), 0) + ex.reduce((n, e) => n + Math.round(e.cost * e.qty), 0);
  return { snapshot, cost, margin: snapshot.net - cost, project: p.project, contact: p.contact, settings: s };
}
