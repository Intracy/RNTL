import { sql } from "drizzle-orm";
import { items, offers, projects, type Tx } from "@/db";
import { CATEGORIES, type Category, type ModelKind } from "./domain";
import { today } from "./format";

/** Nächste freie Inventarnummer, zum Beispiel K-014 oder KB-021. */
export async function nextNumber(tx: Tx, category: string, kind: ModelKind): Promise<string> {
  const prefix = kind === "case" ? "C" : CATEGORIES[category as Category]?.prefix ?? "Z";
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"nr" + prefix}))`);
  const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(substring(${items.number} from '^[A-Z]+-([0-9]+)$')::int), 0)::int` }).from(items).where(sql`${items.number} ~ ${`^${prefix}-[0-9]+$`}`);
  return `${prefix}-${String(n + 1).padStart(3, "0")}`;
}
/** Laufende Nummer je Jahr für Projekte (P2026-014) und Angebote (A2026-118). */
export async function yearNumber(tx: Tx, kind: "P" | "A"): Promise<string> {
  const prefix = `${kind}${today().slice(0, 4)}-`, col = kind === "P" ? projects.number : offers.number, table = kind === "P" ? projects : offers;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${prefix}))`);
  const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(substring(${col} from ${prefix.length + 1}::int)::int), 0)::int` }).from(table).where(sql`${col} like ${prefix + "%"}`);
  return `${prefix}${String(n + 1).padStart(3, "0")}`;
}
