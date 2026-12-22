import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, items, models, offers, projectLines, projects, repairs, reservations } from "@/db";
import { depreciate, estimateMarket, type Method } from "./depreciation";
import { daysBetween, today } from "./format";
import { factorFor, rentalDays } from "./pricing";
import { loadSettings } from "./settings";
/** Einnahmen gegen Kaufpreis und Reparaturen, je Einzelgerät. Eigene Produktionen zählen mit dem internen Mietsatz. */
export async function profit() {
  const t = today(), s = await loadSettings(), its = await db.select({ i: items, m: models }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(and(isNull(items.archivedAt), sql`${items.priceNet} > 0`));
  const uses = await db.select({ itemId: reservations.itemId, qty: reservations.qty, a: projects.startsOn, b: projects.endsOn, disc: projects.discountPct, line: projectLines.dayPrice, source: projects.source, snap: sql<{ discountPct: number } | null>`(select o.snapshot from ${offers} o where o.project_id = projects.id and o.status = 'angenommen' limit 1)` }).from(reservations).innerJoin(projects, eq(projects.id, reservations.projectId)).innerJoin(projectLines, eq(projectLines.id, reservations.lineId)).where(inArray(reservations.state, ["draussen", "zurueck"]));
  const rep = await db.select({ itemId: repairs.itemId, c: sql<number>`sum(${repairs.cost})::int` }).from(repairs).where(eq(repairs.chargeCustomer, false)).groupBy(repairs.itemId);
  return its.map(({ i, m }) => { const own = uses.filter((u) => u.itemId === i.id && u.source !== "leihgabe"), dayPrice = i.dayPrice ?? m.dayPrice ?? 0, income = own.reduce((n, u) => n + Math.round((u.line ?? dayPrice) * factorFor(rentalDays(u.a, u.b), s.scale) * u.qty * (1 - (u.snap?.discountPct ?? u.disc) / 100)), 0), repairsSum = rep.find((r) => r.itemId === i.id)?.c ?? 0; return { id: i.id, number: i.number, name: [m.manufacturer, m.name].filter(Boolean).join(" "), category: m.category, income, price: i.priceNet!, repairs: repairsSum, cost: i.priceNet! + repairsSum, days: own.reduce((n, u) => n + rentalDays(u.a, u.b), 0), uses: own.length, dayPrice, bought: i.purchaseDate, age: i.purchaseDate ? daysBetween(i.purchaseDate, t) : 0, book: i.purchaseDate ? depreciate(i.priceNet!, i.purchaseDate, t, i.depreciation as Method, i.depreciationYears).book : i.priceNet!, market: i.marketValue ?? estimateMarket((m.replacementValue ?? Math.round(i.priceNet! / i.quantity)) * i.quantity, i.purchaseDate, t, i.condition) }; }).sort((a, b) => b.income - a.income || a.number.localeCompare(b.number));
}
