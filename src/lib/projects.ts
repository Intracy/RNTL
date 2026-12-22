import { and, asc, eq, isNull, ne, notInArray, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { contacts, crew, db, items, models, projectLines, projects, reservations } from "@/db";
import { catOrder } from "./domain";
import { can, pageUser } from "./session";

export const parentOptions = async (not?: string): Promise<[string, string][]> => (await db.select({ id: projects.id, name: projects.name }).from(projects).where(and(isNull(projects.parentId), notInArray(projects.status, ["fertig", "abgesagt"]), sql`${projects.source} = 'intern'`, not ? ne(projects.id, not) : undefined)).orderBy(asc(projects.startsOn))).map((p) => [p.id, p.name]);
/** Lädt ein Projekt und prüft, ob die angemeldete Person es sehen darf. */
export async function loadProject(id: string) {
  const me = await pageUser("scan"); if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [r] = await db.select({ p: projects, c: contacts }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(projects.id, id)); if (!r) notFound();
  if (!can(me, "projekte.sehen") && !(await db.select({ id: crew.id }).from(crew).where(and(eq(crew.projectId, id), eq(crew.userId, me.id)))).length) redirect("/kein-zugriff");
  return { me, project: r.p, contact: r.c };
}
export async function packRows(projectId: string) {
  const rows = await db.select({ line: projectLines, model: models }).from(projectLines).innerJoin(models, eq(models.id, projectLines.modelId)).where(eq(projectLines.projectId, projectId));
  const res = await db.select({ r: reservations, number: items.number, code: items.code, caseId: items.caseId, base: items.base }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).where(eq(reservations.projectId, projectId)).orderBy(asc(items.number));
  return rows.sort((a, b) => catOrder(a.model.category) - catOrder(b.model.category) || a.model.name.localeCompare(b.model.name)).map((x) => { const own = res.filter((y) => y.r.lineId === x.line.id); return { ...x, own, got: own.reduce((n, y) => n + y.r.qty, 0) }; });
}
