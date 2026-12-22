import Link from "next/link";
import { notFound } from "next/navigation";
import { putInCase, takeFromCase } from "@/actions/inventory";
import { Act, Form, Print } from "@/components/client";
import { Empty, Head, ItemStat, Pic, Tape } from "@/components/ui";
import { db } from "@/db";
import { loadItems } from "@/lib/availability";
import { catOrder } from "@/lib/domain";
import { eur0 } from "@/lib/format";
import { can, pageUser } from "@/lib/session";
export const metadata = { title: "Case" };
export default async function Case({ params }: { params: Promise<{ id: string }> }) {
  const me = await pageUser("inventar.sehen"), { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound(); const [c] = await loadItems(db, { ids: [id] }); if (!c || c.model.kind !== "case") notFound();
  const inside = (await loadItems(db, { caseId: id })).sort((a, b) => catOrder(a.model.category) - catOrder(b.model.category)), edit = can(me, "inventar.bearbeiten"), kg = (inside.reduce((n, r) => n + (r.model.weightG ?? 0) * r.item.quantity, 0) + (c.model.weightG ?? 0)) / 1000, value = inside.reduce((n, r) => n + (r.model.replacementValue != null ? r.model.replacementValue * r.item.quantity : r.item.priceNet ?? 0), 0), away = inside.filter((r) => ["LIVE", "SERVICE"].includes(r.state.status) && r.state.status !== c.state.status), next = c.state.next;
  return <div className="split"><div className="flex flex-col gap-4 min-w-0"><Head title={c.model.name}><Print>Inhaltsliste drucken</Print><Link className="btn" href={`/inventar/etiketten?ids=${id}`}>Etikett</Link></Head>
    {inside.length ? <div className="rounded-[26px] p-3" style={{ border: "5px solid var(--line)", background: "var(--over)" }}><div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gridAutoRows: 150, gridAutoFlow: "dense" }}>{inside.map((r, k) => { const miss = away.includes(r); return <Link key={r.item.id} href={`/inventar?g=${r.item.id}`} className="rounded-xl flex flex-col items-center justify-center p-3 relative no-underline" style={{ background: "color-mix(in srgb, var(--ground) 70%, #000)", color: "#f3f3f1", boxShadow: "inset 0 6px 18px rgb(0 0 0 / .55)", ...(k === 0 ? { gridColumn: "span 2", gridRow: "span 2" } : k < 3 ? { gridColumn: "span 2" } : {}), ...(miss ? { outline: "2px dashed #f3f3f1", outlineOffset: -4 } : {}) }}><Pic src={r.model.image} h={k === 0 ? 190 : 84} className={miss ? "opacity-25" : ""} />{miss ? <b className="absolute rounded-md px-3 py-1 bg-ink text-ground">Fehlt</b> : <span className="text-[13px] text-center leading-tight">{r.item.quantity > 1 ? `${r.item.quantity} × ` : ""}{r.model.name}</span>}</Link>; })}</div></div> : <Empty title="Dieses Case ist noch leer">Scanne Geräte hinein oder gib ihre Inventarnummer ein.</Empty>}</div>
    <aside className="over flex flex-col gap-4"><div><Tape cat={c.model.category} fs={17}>{c.item.number} Case</Tape><h2 className="mt-2">{c.model.name}</h2><ItemStat state={c.state} /></div>
      {away.length ? <div className="inset"><b className="font-semibold block">{away.length === 1 ? "1 Teil fehlt" : `${away.length} Teile fehlen`}</b><span className="text-muted">{away.map((r) => `${r.model.name}: ${r.state.status}`).join(", ")}</span></div> : null}
      <div className="rows">{inside.map((r) => <div key={r.item.id} className="py-2 flex items-center justify-between gap-3"><span>{r.item.quantity > 1 ? `${r.item.quantity} × ` : ""}{r.model.name}</span><span className="flex items-center gap-2"><Tape cat={r.model.category}>{r.item.number}</Tape>{edit ? <Act action={takeFromCase} data={{ id: r.item.id }} className="link" title={`${r.item.number} herausnehmen`}>Raus</Act> : null}</span></div>)}</div>
      {edit ? <Form action={putInCase} submit="Hineinlegen" submitClass="btn" className="flex gap-2 items-start" reset><input type="hidden" name="caseId" value={id} /><input name="code" className="in" placeholder="Nummer oder Scan" aria-label="Gerät hineinlegen" required /></Form> : null}
      <div className="kv"><span>Teile</span><span>{inside.reduce((n, r) => n + r.item.quantity, 0)}</span><span>Gewicht</span><span>{kg.toLocaleString("de-DE", { maximumFractionDigits: 1 })} kg</span>{can(me, "werte") ? <><span>Neuwert</span><span>{eur0(value)}</span></> : null}</div>
      {next && can(me, "scan") ? <Link className="btn btn-live" href={`/scan/${next.projectId}?modus=ausgabe`}>Case auf LIVE schalten</Link> : null}</aside></div>;
}
