import Link from "next/link";
import { and, asc, inArray, sql } from "drizzle-orm";
import { openCode } from "@/actions/scan";
import { QuickScan } from "@/components/quick-scan";
import { Empty, Head, Stat } from "@/components/ui";
import { crew, db, projects } from "@/db";
import { PROJECT_LED } from "@/lib/domain";
import { range } from "@/lib/format";
import { can, pageUser } from "@/lib/session";
import { assignedTo } from "@/lib/sqlbits";
export const metadata = { title: "Scan" };
export default async function Scan() {
  const me = await pageUser("scan"), rows = await db.select().from(projects).where(and(inArray(projects.status, ["geplant", "bereit", "live"]), can(me, "projekte.sehen") ? undefined : assignedTo(me.id))).orderBy(sql`${projects.status} = 'live' desc`, asc(projects.startsOn)).limit(30);
  return <div className="split"><div className="flex flex-col gap-4"><Head title="Womit geht es los?" info="Wähle eine Produktion. Danach klappt das Scannen auch ohne Netz." />{rows.length ? rows.map((p) => <Link key={p.id} href={`/scan/${p.id}`} className="card no-underline flex flex-wrap justify-between items-center gap-3 hover:bg-over"><span><b className="font-semibold text-[19px] block">{p.name}</b><span className="text-muted">{range(p.startsOn, p.endsOn)}{p.venue ? `, ${p.venue}` : ""}</span></span><span className="flex items-center gap-4"><Stat s={PROJECT_LED[p.status].led} size={14} fs={18} /><b className="font-semibold">{p.status === "live" ? "Rückgabe" : p.status === "bereit" ? "Ausgabe" : "Packen"} ›</b></span></Link>) : <Empty title="Gerade steht nichts an">Sobald eine Produktion geplant ist, kannst du sie hier packen.</Empty>}</div><aside className="over flex flex-col gap-4"><h2>Gerät nachschlagen</h2><QuickScan action={openCode} data={{}} /></aside></div>;
}
