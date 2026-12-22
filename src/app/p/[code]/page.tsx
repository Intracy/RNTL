import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { Print } from "@/components/client";
import { Shell } from "@/components/public-shell";
import { Led, Stat, Tape } from "@/components/ui";
import { db, projects } from "@/db";
import { PROJECT_LED } from "@/lib/domain";
import { addDays, dLong, plural, range, today } from "@/lib/format";
import { packRows } from "@/lib/projects";
export const metadata = { title: "Packliste" };
/** Gastlink: genau eine Packliste, ohne Kunde und Preise, gültig bis zum Tag nach der Rückgabe. */
export default async function Gast({ params }: { params: Promise<{ code: string }> }) {
  const [p] = await db.select().from(projects).where(eq(projects.guestCode, (await params).code)); if (!p || addDays(p.endsOn, 1) < today() || p.status === "abgesagt") notFound(); const rows = await packRows(p.id);
  return <Shell right={<Print>Drucken</Print>}><h1>{p.name}</h1><p className="text-muted mt-1">{range(p.startsOn, p.endsOn, true)}{p.venue ? `, ${p.venue}` : ""}</p><div className="mt-3"><Stat s={PROJECT_LED[p.status].led} info={plural(rows.reduce((n, r) => n + r.line.qty, 0), "Teil", "Teile")} size={14} fs={18} /></div><div className="card rows !py-1 mt-6">{rows.map((r) => { const st = r.own.map((o) => o.r.state), done = st.length > 0 && st.every((x) => x === "draussen"), ready = st.length > 0 && st.every((x) => x === "gepackt" || x === "draussen"); return <div key={r.line.id} className="py-3 flex items-center gap-4"><Tape cat={r.model.category}>{r.model.category}</Tape><span className="flex-1"><b className="font-semibold block">{r.line.qty} × {r.model.manufacturer} {r.model.name}</b><span className="text-muted">{r.own.map((o) => o.number).join(", ")}</span></span><Led s={done ? "LIVE" : ready ? "READY" : "ON CUE"} size={16} /></div>; })}</div><p className="hint mt-4">Dieser Link gilt bis {dLong(addDays(p.endsOn, 1))}.</p></Shell>;
}
