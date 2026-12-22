import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { closeStocktake, stocktakeScan } from "@/actions/inventory";
import { Act } from "@/components/client";
import { QuickScan } from "@/components/quick-scan";
import { Bar, Head, ItemStat, Tape } from "@/components/ui";
import { db, stocktakes, stocktakeScans } from "@/db";
import { loadItems } from "@/lib/availability";
import { pageUser } from "@/lib/session";
export const metadata = { title: "Inventur" };
export default async function One({ params }: { params: Promise<{ id: string }> }) {
  await pageUser("scan"); const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound(); const [s] = await db.select().from(stocktakes).where(eq(stocktakes.id, id)); if (!s) notFound(); const seen = new Set((await db.select().from(stocktakeScans).where(eq(stocktakeScans.stocktakeId, id))).map((x) => x.itemId)), all = (await loadItems(db)).filter((r) => !s.locationId || r.item.locationId === s.locationId), want = all.filter((r) => r.state.status !== "LIVE" || seen.has(r.item.id)), miss = want.filter((r) => !seen.has(r.item.id)), out = all.length - want.length;
  return <div className="split"><div className="flex flex-col gap-4 min-w-0"><Head title={s.name} info={s.closedAt ? "Abgeschlossen" : "Scanne alle Geräte, die du findest."}>{s.closedAt ? null : <Act action={closeStocktake} data={{ id }} className="btn btn-strong" confirm="Inventur abschließen?">Abschließen</Act>}</Head><div className="card"><div className="flex justify-between mb-2"><b className="cond text-[26px] font-semibold">{want.length - miss.length} von {want.length}</b><span className="text-muted">{out ? `${out} gerade LIVE` : ""}</span></div><Bar pct={want.length ? ((want.length - miss.length) / want.length) * 100 : 0} h={14} /></div><h2>{miss.length ? "Noch nicht gefunden" : "Alle Geräte an Bord"}</h2>{miss.length ? <div className="card rows !py-1">{miss.map((r) => <Link key={r.item.id} href={`/inventar?g=${r.item.id}`} className="flex items-center gap-4 py-2.5 no-underline"><Tape cat={r.model.category}>{r.item.number}</Tape><span className="flex-1">{r.model.manufacturer} {r.model.name}</span><ItemStat state={r.state} /></Link>)}</div> : null}</div>{s.closedAt ? null : <aside className="over flex flex-col gap-4"><h2>Scannen</h2><QuickScan action={stocktakeScan} data={{ id }} /><p className="hint">RFID-Leser und Handscanner funktionieren wie eine Tastatur. Du kannst auch viele Codes auf einmal einfügen.</p></aside>}</div>;
}
