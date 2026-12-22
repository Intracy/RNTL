import Link from "next/link";
import { and, desc, eq, inArray, ilike, notInArray, or, sql } from "drizzle-orm";
import { LiveSearch } from "@/components/client";
import { Empty, Head, Stat } from "@/components/ui";
import { contacts, crew, db, projectLines, projects, reservations } from "@/db";
import { PROJECT_LED } from "@/lib/domain";
import { plural, range } from "@/lib/format";
import { can, pageUser } from "@/lib/session";
import { assignedTo, bookedOf, partsOf } from "@/lib/sqlbits";
export const metadata = { title: "Projekte" };
export default async function Projekte({ searchParams }: { searchParams: Promise<{ q?: string; z?: string }> }) {
  const me = await pageUser("scan"), { q, z } = await searchParams, mine = !can(me, "projekte.sehen"), done = z === "fertig", like = q ? `%${q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const rows = await db.select({ p: projects, c: contacts.name, n: partsOf, got: bookedOf, parent: sql<string | null>`(select p2.name from projects p2 where p2.id = ${projects.parentId})` }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId))
    .where(and(done ? inArray(projects.status, ["fertig", "abgesagt"]) : notInArray(projects.status, ["fertig", "abgesagt"]), sql`${projects.source} <> 'leihgabe'`, like ? or(ilike(projects.name, like), ilike(contacts.name, like), ilike(projects.number, like), ilike(projects.venue, like)) : undefined, mine ? assignedTo(me.id) : undefined)).orderBy(done ? desc(projects.startsOn) : projects.startsOn).limit(200);
  return <><Head title="Projekte" info={mine ? "Produktionen, für die du eingeteilt bist" : undefined}>{can(me, "projekte.bearbeiten") ? <Link className="btn btn-strong" href="/projekte/neu">Produktion anlegen</Link> : null}</Head><div className="flex flex-wrap gap-3"><div className="flex-1 min-w-[240px]"><LiveSearch value={q} placeholder="Name, Kunde oder Ort" /></div><div className="seg" style={{ background: "var(--panel)" }}><Link href="/projekte" aria-current={done ? undefined : "page"}>Laufend und geplant</Link><Link href="/projekte?z=fertig" aria-current={done ? "page" : undefined}>Abgeschlossen</Link></div></div>
    {rows.length ? <div className="card tbl-wrap !p-0"><table className="tbl"><thead><tr><th>Produktion</th><th>Zeitraum</th><th>Kunde</th><th>Status</th><th>Teile</th></tr></thead><tbody>{rows.map(({ p, c, n, got, parent }) => <tr key={p.id}><td><Link href={`/projekte/${p.id}`} className="font-semibold no-underline hover:underline">{p.name}</Link><span className="text-muted block">{p.number}{parent ? `, Teil von ${parent}` : p.venue ? `, ${p.venue}` : ""}</span></td><td className="whitespace-nowrap">{range(p.startsOn, p.endsOn, true)}</td><td>{c ?? "–"}</td><td><Stat s={PROJECT_LED[p.status].led} info={PROJECT_LED[p.status].label} /></td><td>{n}{got < n && !done ? <b className="font-semibold block whitespace-nowrap">{plural(n - got, "fehlt", "fehlen")}</b> : null}</td></tr>)}</tbody></table></div> : <Empty title={q ? "Nichts gefunden" : done ? "Noch nichts abgeschlossen" : mine ? "Du bist gerade nicht eingeteilt" : "Noch keine Produktion"} />}</>;
}
