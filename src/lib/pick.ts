import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { contacts, db, invoices, items, locations, models } from "@/db";
import { catOrder } from "./domain";
import { eur } from "./format";
/** Auswahllisten für Formulare. */
export const locationOptions = async (): Promise<[string, string][]> => (await db.select().from(locations).orderBy(asc(locations.site), asc(locations.name))).map((l) => [l.id, `${l.site}, ${l.name}`]);
export const caseOptions = async (): Promise<[string, string][]> => (await db.select({ id: items.id, number: items.number, name: models.name }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(and(eq(models.kind, "case"), isNull(items.archivedAt))).orderBy(asc(items.number))).map((c) => [c.id, `${c.number}, ${c.name}`]);
export const invoiceOptions = async (): Promise<[string, string][]> => (await db.select().from(invoices).orderBy(desc(invoices.date)).limit(300)).map((i) => [i.id, `${i.dealer || "Beleg"} ${i.number}, ${eur(i.net)}`]);
export const modelOptions = async (): Promise<[string, string][]> => (await db.select().from(models)).sort((a, b) => catOrder(a.category) - catOrder(b.category) || a.name.localeCompare(b.name)).map((m) => [m.id, `${m.category}: ${[m.manufacturer, m.name].filter(Boolean).join(" ")}`]);
export const contactOptions = async (): Promise<[string, string][]> => (await db.select().from(contacts).orderBy(asc(contacts.name))).map((c) => [c.id, c.name]);
