import Link from "next/link";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { AutoRefresh } from "@/components/client";
import { Cmd, Led, Mark, Stat } from "@/components/ui";
import { PAPER } from "@/lib/brand";
import { db, projectLines, projects, reservations } from "@/db";
import { loadItems } from "@/lib/availability";
import { PROJECT_LED, STATUS, type Status } from "@/lib/domain";
import { addDays, dLong, daysBetween, plural, range, today } from "@/lib/format";
import { pageUser } from "@/lib/session";
import { outOf, partsOf } from "@/lib/sqlbits";
export const metadata = { title: "Live", icons: { icon: "/icon-live.svg?v=2" } };
/** Monitor fürs Lager: läuft ohne Bedienung und aktualisiert sich selbst. */
export default async function Live() {
  await pageUser("projekte.sehen"); const t = today();
  const rows = await db.select({ p: projects, n: partsOf, out: outOf }).from(projects).where(and(inArray(projects.status, ["live", "bereit", "geplant", "zurueck"]), sql`${projects.source} <> 'leihgabe'`, gte(projects.endsOn, addDays(t, -60)))).orderBy(asc(projects.startsOn));
  const counts = Object.fromEntries(STATUS.map((s) => [s, 0])) as Record<Status, number>; for (const { state } of await loadItems(db)) for (const [k, v] of Object.entries(state.counts)) counts[k as Status] += v ?? 0;
  const live = rows.filter((r) => r.p.status === "live"), order = { zurueck: 0, bereit: 1, geplant: 2 } as Record<string, number>, next = rows.filter((r) => r.p.status !== "live").sort((a, b) => order[a.p.status] - order[b.p.status] || a.p.startsOn.localeCompare(b.p.startsOn)).slice(0, 7), on = live.length > 0;
  const back = (e: string) => { const d = daysBetween(t, e); return d < 0 ? `überfällig seit ${plural(-d, "Tag", "Tagen")}` : d === 0 ? "zurück heute" : d === 1 ? "zurück morgen" : `zurück am ${dLong(e)}`; };
  return (
    <main className="min-h-dvh flex flex-col" style={{ background: "var(--ground)" }}><AutoRefresh seconds={20} />
      <div className="flex-1 grid lg:grid-cols-[2fr_3fr]">
        <section className="flex flex-col justify-between gap-10 p-8 lg:p-14" style={on ? { background: "#30d158", color: "#0e0e10" } : { background: "var(--over)" }}>
          <div className="flex items-center justify-between gap-4"><Link href="/" aria-label="Zurück zu Control"><Mark size={92} live={on} core={on ? PAPER : undefined} /></Link><b className="disp" style={{ fontSize: 28, fontWeight: 600 }}>{new Date(t + "T12:00Z").toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" })}</b></div>
          <div><h1 style={{ fontSize: "clamp(90px, 13vw, 230px)", lineHeight: 0.88, letterSpacing: "-.05em" }}>{on ? "LIVE" : <span style={{ fontSize: ".58em" }}>STANDBY</span>}</h1>{on ? live.slice(0, 4).map(({ p, n, out }) => <div key={p.id} className="mt-6"><Link href={`/projekte/${p.id}`} className="disp no-underline font-semibold block" style={{ fontSize: live.length > 2 ? 32 : 46, lineHeight: 1.05 }}>{p.name}</Link><span style={{ fontSize: 24, fontWeight: 500 }}>{out < n ? `${out} von ${n} Teilen draußen` : plural(n, "Teil", "Teile")}, {back(p.endsOn)}</span></div>) : <p className="mt-8"><Cmd fs={26}>Alles auf Standby.</Cmd></p>}</div><span />
        </section>
        <section className="p-8 lg:p-14"><h2 style={{ fontSize: 40 }}>Als Nächstes</h2><div className="rows mt-6 border-t border-hair">{next.map(({ p, n }) => <Link key={p.id} href={`/projekte/${p.id}`} className="grid grid-cols-[150px_1fr] sm:grid-cols-[210px_1fr_auto] items-center gap-5 py-5 no-underline"><Stat s={PROJECT_LED[p.status].led} size={22} fs={30} /><span><b className="block font-semibold" style={{ fontSize: 26, lineHeight: 1.2 }}>{p.name}</b><span className="text-muted" style={{ fontSize: 20 }}>{p.status === "zurueck" ? "Zurück, Prüfung offen" : range(p.startsOn, p.endsOn)}</span></span><b className="font-semibold hidden sm:block" style={{ fontSize: 24 }}>{plural(n, "Teil", "Teile")}</b></Link>)}{next.length ? null : <p className="text-muted py-8" style={{ fontSize: 24 }}>Keine weiteren Produktionen geplant.</p>}</div></section>
      </div>
      <footer className="grid grid-cols-3 sm:grid-cols-7 gap-6 p-8 lg:px-14" style={{ background: "var(--panel)" }}>{STATUS.map((s) => <div key={s}><b className="disp block" style={{ fontSize: 58, lineHeight: 1, fontWeight: 600 }}>{counts[s]}</b><span className="inline-flex items-center gap-3 mt-2"><Led s={s} size={15} /><b className="st" style={{ fontSize: 20 }}>{s}</b></span></div>)}</footer>
    </main>
  );
}
