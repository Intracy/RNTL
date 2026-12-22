import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { startStocktake } from "@/actions/inventory";
import { Form } from "@/components/client";
import { Empty, Head, In, Sel } from "@/components/ui";
import { db, stocktakes, stocktakeScans } from "@/db";
import { dLong, plural, today } from "@/lib/format";
import { locationOptions } from "@/lib/pick";
import { pageUser } from "@/lib/session";
import { scansOf } from "@/lib/sqlbits";
export const metadata = { title: "Inventur" };
export default async function Inventur() {
  await pageUser("scan"); const rows = await db.select({ s: stocktakes, n: scansOf }).from(stocktakes).orderBy(desc(stocktakes.startedAt)), loc = await locationOptions();
  return <div className="split"><div className="flex flex-col gap-4"><Head title="Inventur" />{rows.length ? <div className="card rows !py-1">{rows.map(({ s, n }) => <Link key={s.id} href={`/inventar/inventur/${s.id}`} className="flex justify-between gap-3 py-3 no-underline"><span><b className="font-semibold block">{s.name}</b><span className="text-muted">{dLong(s.startedAt)}{s.locationId ? `, ${loc.find(([i]) => i === s.locationId)?.[1] ?? ""}` : ""}</span></span><span className="text-right">{plural(n, "Gerät", "Geräte")}<span className="text-muted block">{s.closedAt ? "abgeschlossen" : "läuft"}</span></span></Link>)}</div> : <Empty title="Noch keine Inventur">Scanne einmal alles durch. Standby zeigt danach, was fehlt.</Empty>}</div><aside className="over"><h2>Inventur starten</h2><Form action={startStocktake} submit="Starten" className="flex flex-col gap-4 mt-4"><In label="Name" name="name" defaultValue={`Inventur ${today().slice(0, 4)}`} required /><Sel label="Bereich" name="locationId" options={[["", "Gesamtes Inventar"], ...loc]} /></Form></aside></div>;
}
