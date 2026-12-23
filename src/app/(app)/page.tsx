import Link from "next/link";
import { and, asc, eq, gte, isNull, lte, notInArray, sql } from "drizzle-orm";
import { toggleTask } from "@/actions/projects";
import { answerRequest } from "@/actions/projects";
import { Act } from "@/components/client";
import { Cmd, Empty, Head, Stat } from "@/components/ui";
import { contacts, db, foundMessages, inspections, items, licenses, models, offers, projectLines, projects, repairs, reservations, stocktakes, tasks } from "@/db";
import { catColor, catOrder, PROJECT_LED } from "@/lib/domain";
import { addDays, dShort, dTime, plural, range, today } from "@/lib/format";
import { firmwareView } from "@/lib/firmware";
import { can, pageUser } from "@/lib/session";
import { partsOf } from "@/lib/sqlbits";
import { redirect } from "next/navigation";

export const metadata = { title: "Control" };
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
export default async function Control({ searchParams }: { searchParams: Promise<{ ab?: string }> }) {
  const me = await pageUser(); if (me.role === "mietkunde") redirect("/shop"); if (!can(me, "projekte.sehen")) redirect("/projekte");
  const t = today(), ab = (await searchParams).ab, start = ab && /^\d{4}-\d\d-\d\d$/.test(ab) ? ab : addDays(t, -((new Date(t + "T12:00Z").getUTCDay() + 6) % 7)), N = 21, end = addDays(start, N - 1), days = Array.from({ length: N }, (_, i) => addDays(start, i));
  const [res, prods, req, found, insp, lic, warr, late, todo, fw, answered, inv] = await Promise.all([
    db.select({ id: items.id, number: items.number, name: sql<string>`trim(${models.manufacturer} || ' ' || ${models.name})`, category: models.category, kind: models.kind, s: reservations.startsOn, e: reservations.endsOn, state: reservations.state, project: projects.name, pid: projects.id }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).innerJoin(models, eq(models.id, items.modelId)).innerJoin(projects, eq(projects.id, reservations.projectId)).where(and(lte(reservations.startsOn, end), gte(reservations.endsOn, start), notInArray(projects.status, ["abgesagt"]))),
    db.select({ p: projects, n: partsOf }).from(projects).where(and(notInArray(projects.status, ["abgesagt", "fertig"]), sql`${projects.source} <> 'leihgabe'`)).orderBy(asc(projects.startsOn)).limit(9),
    db.select({ p: projects, c: contacts, offer: sql<boolean>`exists(select 1 from ${offers} where ${offers.projectId} = projects.id)`, n: partsOf }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(and(eq(projects.status, "anfrage"), eq(projects.source, "shop"))).orderBy(asc(projects.createdAt)),
    db.select({ f: foundMessages, number: items.number, name: models.name }).from(foundMessages).innerJoin(items, eq(items.id, foundMessages.itemId)).innerJoin(models, eq(models.id, items.modelId)).where(isNull(foundMessages.readAt)),
    db.select({ i: inspections, name: models.name, number: items.number }).from(inspections).innerJoin(items, eq(items.id, inspections.itemId)).innerJoin(models, eq(models.id, items.modelId)).where(and(isNull(items.archivedAt), lte(inspections.nextDue, addDays(t, 30)))).orderBy(asc(inspections.nextDue)).limit(5),
    db.select().from(licenses).where(and(gte(licenses.expiresAt, t), lte(licenses.expiresAt, addDays(t, 21)))),
    can(me, "werte") ? db.select({ number: items.number, id: items.id, name: models.name, w: items.warrantyUntil }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(and(isNull(items.archivedAt), gte(items.warrantyUntil, t), lte(items.warrantyUntil, addDays(t, 60)))).orderBy(asc(items.warrantyUntil)).limit(3) : [],
    db.select({ p: projects }).from(projects).where(and(eq(projects.status, "live"), lte(projects.endsOn, addDays(t, 1)))).orderBy(asc(projects.endsOn)),
    db.select({ t: tasks, p: projects.name }).from(tasks).leftJoin(projects, eq(projects.id, tasks.projectId)).where(isNull(tasks.doneAt)).orderBy(sql`${tasks.dueOn} nulls last`).limit(6),
    db.select({ m: models, inst: items.firmwareInstalled }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(and(isNull(items.archivedAt), sql`${models.firmwareLatest} is not null`)),
    db.select({ id: repairs.id, title: repairs.title, name: models.name, number: items.number, due: repairs.dueOn, state: repairs.state }).from(repairs).innerJoin(items, eq(items.id, repairs.itemId)).innerJoin(models, eq(models.id, items.modelId)).where(isNull(repairs.doneAt)).limit(3),
    db.select().from(stocktakes).where(isNull(stocktakes.closedAt)).limit(2),
  ]);
  const rows = new Map<string, { name: string; number: string; category: string; bars: typeof res }>();
  for (const r of res.filter((r) => r.kind !== "menge").sort((a, b) => catOrder(a.category) - catOrder(b.category) || a.number.localeCompare(b.number))) (rows.get(r.id) ?? rows.set(r.id, { name: r.name, number: r.number, category: r.category, bars: [] }).get(r.id)!).bars.push(r);
  const live = prods.filter((p) => p.p.status === "live").length, upd = [...new Map(fw.filter((f) => firmwareView(f.m, f.inst).key === "update").map((f) => [f.m.id, f.m])).values()];
  const link = (href: string, a: string, b: string, k: string) => <Link key={k} href={href} className="flex items-center justify-between gap-3 py-3 no-underline"><span className="min-w-0"><b className="block font-semibold">{a}</b><span className="text-muted">{b}</span></span><span aria-hidden className="text-muted text-xl">›</span></Link>;
  const list = [
    ...found.map((f) => link("/care", "Jemand hat etwas gefunden", `${f.name}, ${f.number}`, f.f.id)), ...late.map(({ p }) => link(`/projekte/${p.id}`, p.endsOn < t ? "Überfällig" : p.endsOn === t ? "Kommt heute zurück" : "Kommt morgen zurück", p.name, p.id)),
    ...upd.slice(0, 2).map((m) => link("/care", "Neue Firmware", `${m.manufacturer} ${m.name}, ${m.firmwareLatest}`, m.id)), ...insp.map((i) => link("/care", i.i.nextDue < t ? "Prüfung überfällig" : `Prüfung fällig bis ${dShort(i.i.nextDue)}`, `${i.name}, ${i.i.title}`, i.i.id)),
    ...answered.map((r) => link(`/care/${r.id}`, `${r.name} im SERVICE`, `${r.title}${r.due ? `, bis ${dShort(r.due)}` : ""}`, r.id)), ...lic.map((l) => link("/inventar/lizenzen", l.autoRenew && !l.cancelPlanned ? `${l.name} verlängert sich` : `${l.name} läuft aus`, dShort(l.expiresAt), l.id)), ...warr.map((w) => link(`/inventar?g=${w.id}`, "Garantie endet bald", `${w.name}, ${w.number}, ${dShort(w.w)}`, "w" + w.id)), ...inv.map((s) => link(`/inventar/inventur/${s.id}`, "Inventur läuft", s.name, s.id)),
  ];
  return (
    <div className="split">
      <div className="flex flex-col gap-5 min-w-0">
        <Head title={new Date(t + "T12:00Z").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} info={<Cmd live={live > 0}>{live ? `${plural(live, "Produktion ist", "Produktionen sind")} LIVE.` : "Alles auf Standby."}</Cmd>}>{can(me, "projekte.bearbeiten") ? <Link className="btn btn-strong" href="/projekte/neu">Produktion anlegen</Link> : null}</Head>
        <section className="card" aria-label="Belegung">
          <div className="flex items-center justify-between gap-3 mb-3"><h2 style={{ fontSize: 21 }}>Belegung</h2><div className="flex gap-2"><Link className="btn btn-sm" aria-label="Zwei Wochen zurück" href={`/?ab=${addDays(start, -14)}`}>‹</Link><Link className="btn btn-sm" href="/">Heute</Link><Link className="btn btn-sm" aria-label="Zwei Wochen weiter" href={`/?ab=${addDays(start, 14)}`}>›</Link></div></div>
          <div className="overflow-x-auto"><div style={{ minWidth: 800 }}>
            <div className="grid text-center text-[13px]" style={{ gridTemplateColumns: `236px repeat(${N}, 1fr)` }}><span />{days.map((d) => { const w = new Date(d + "T12:00Z").getUTCDay(); return <span key={d} className="py-1" style={{ color: w % 6 ? "var(--ink)" : "var(--muted)" }}>{WD[w]}<b className="block font-semibold rounded-md mx-[3px]" style={d === t ? { background: "var(--ink)", color: "var(--ground)" } : {}}>{Number(d.slice(8))}</b></span>; })}</div>
            {rows.size ? [...rows].map(([id, r]) => { const lanes: (typeof res)[] = []; for (const b of [...r.bars].sort((x, y) => x.s.localeCompare(y.s))) { const l = lanes.find((x) => x.at(-1)!.e < b.s); if (l) l.push(b); else lanes.push([b]); } return (
              <div key={id} className="grid items-center border-t border-hair py-[7px]" style={{ gridTemplateColumns: `236px repeat(${N}, 1fr)`, gridAutoRows: 28 }}><Link href={`/inventar?g=${id}`} className="truncate no-underline pr-2 font-medium" style={{ gridRow: `1 / span ${lanes.length}` }} title={`${r.name}, ${r.number}`}><span className="font-mono text-[13px] text-muted font-normal mr-2">{r.number}</span>{r.name}</Link>
                {lanes.flatMap((l, li) => l.map((b) => { const a = Math.max(0, days.indexOf(b.s < start ? start : b.s)), z = b.e > end ? N - 1 : days.indexOf(b.e), hold = b.state === "angefragt"; return <Link key={b.pid + b.s} href={`/projekte/${b.pid}`} title={`${b.project}, ${range(b.s, b.e)}`} className="truncate no-underline px-2 text-[13px] font-semibold leading-[24px] h-[26px]" style={{ gridRow: li + 1, gridColumn: `${a + 2} / ${z + 3}`, ...{ borderLeft: `5px solid ${catColor(r.category)}` }, ...(hold ? { outline: "1.5px dashed var(--line)", outlineOffset: -1.5 } : b.state === "draussen" ? { background: "#30d158", color: "#0e0e10" } : { background: "color-mix(in srgb, var(--ink) 20%, var(--panel))", opacity: b.state === "zurueck" ? 0.55 : 1 }) }}>{b.project}</Link>; }))}</div>); })
              : <p className="text-muted py-6">In diesen drei Wochen ist noch nichts gebucht.</p>}
          </div></div>
        </section>
        <section className="flex flex-col gap-3"><h2 style={{ fontSize: 21 }}>Produktionen</h2>{prods.length ? <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>{prods.map(({ p, n }) => <Link key={p.id} href={`/projekte/${p.id}`} className="card no-underline flex flex-col gap-1 hover:bg-over"><b className="font-semibold text-[17px]">{p.name}</b><span className="text-muted">{range(p.startsOn, p.endsOn)}</span><span className="mt-2">{p.status === "anfrage" ? <b className="font-semibold">Anfrage wartet auf dich</b> : <Stat s={PROJECT_LED[p.status].led} info={plural(n, "Teil", "Teile")} />}</span></Link>)}</div> : <Empty title="Noch keine Produktion">Lege die erste an, dann erscheint sie hier und in der Belegung.</Empty>}</section>
      </div>
      <aside className="over"><h2>Zu erledigen</h2>
        <div className="rows mt-3">
          {req.map(({ p, c, n, offer }) => <div key={p.id} className="py-3 flex flex-col gap-1"><b className="font-semibold">{offer ? "Angebot wartet auf den Kunden" : "Neue Mietanfrage"}</b><span className="text-muted">{c?.name}, {range(p.startsOn, p.endsOn)}, {plural(n, "Teil", "Teile")}{p.holdUntil && !offer ? `. Vorgemerkt bis ${dTime(p.holdUntil)} Uhr.` : ""}</span><div className="flex gap-2 mt-2"><Link className="btn btn-main flex-1" href={`/projekte/${p.id}`}>Ansehen</Link>{!offer && can(me, "kontakte") ? <Act action={answerRequest} data={{ id: p.id, yes: false }} confirm="Diese Anfrage ablehnen? Der Kunde bekommt eine Nachricht.">Ablehnen</Act> : null}</div></div>)}
          {list}
          {todo.map(({ t: x, p }) => <div key={x.id} className="py-3 flex items-start justify-between gap-3"><span><b className="font-semibold block">{x.title}</b><span className="text-muted">{[p, x.dueOn && `bis ${dShort(x.dueOn)}`].filter(Boolean).join(", ")}</span></span><Act action={toggleTask} data={{ id: x.id }} className="btn btn-sm">Erledigt</Act></div>)}
          {!req.length && !list.length && !todo.length ? <p className="text-muted py-4">Alles erledigt. All systems ready.</p> : null}
        </div>
      </aside>
    </div>
  );
}
