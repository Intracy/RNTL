import Link from "next/link";
import { asc } from "drizzle-orm";
import { LiveSearch } from "@/components/client";
import { Empty, Head, ItemStat, Pic, Tape } from "@/components/ui";
import { ItemOverlay } from "@/components/item-overlay";
import { ItemTable } from "@/components/item-table";
import { db, locations } from "@/db";
import { loadItems } from "@/lib/availability";
import { CATEGORY_NAMES, catColor, catOrder, normNumber, STATUS, STATUS_COLOR } from "@/lib/domain";
import { depreciate, type Method } from "@/lib/depreciation";
import { firmwareView } from "@/lib/firmware";
import { today } from "@/lib/format";
import { can, pageUser } from "@/lib/session";

export const metadata = { title: "Inventar" };
type SP = { q?: string; k?: string; s?: string; g?: string; ansicht?: string; reiter?: string; archiv?: string };
export default async function Inventar({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await pageUser("inventar.sehen"), sp = await searchParams, list = sp.ansicht === "liste", archive = sp.archiv === "1";
  const all = (await loadItems(db, archive ? { archived: true } : {})).sort((a, b) => catOrder(a.model.category) - catOrder(b.model.category) || a.item.number.localeCompare(b.item.number, "de", { numeric: true }));
  const q = (sp.q ?? "").toLowerCase().trim(), rows = all.filter((r) => (!sp.k || r.model.category === sp.k) && (!sp.s || r.state.status === sp.s) && (!q || `${r.item.number} ${normNumber(r.item.number)} ${r.model.manufacturer} ${r.model.name} ${r.item.serial ?? ""} ${r.item.code} ${r.model.description}`.toLowerCase().includes(q)));
  const locs = await db.select().from(locations).orderBy(asc(locations.site), asc(locations.name)), loc = new Map(locs.map((l) => [l.id, l.name])), cases = new Map(all.map((r) => [r.item.id, r.item.number]));
  const href = (p: Partial<SP>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...sp, ...p })) if (v) u.set(k, v); const s = u.toString(); return `/inventar${s ? `?${s}` : ""}`; };
  const sel = sp.g && /^[0-9a-f-]{36}$/.test(sp.g) ? sp.g : null;
  return (
    <div className={sel ? "split sheet" : ""} style={{ "--w": "430px" } as React.CSSProperties}>
      <div className="flex flex-col gap-4 min-w-0">
        <Head title={archive ? "Archiv" : "Inventar"}><div className="seg" style={{ background: "var(--panel)" }}><Link href={href({ ansicht: undefined })} aria-current={list ? undefined : "page"}>Kacheln</Link><Link href={href({ ansicht: "liste", g: undefined })} aria-current={list ? "page" : undefined}>Liste</Link></div>{can(me, "inventar.bearbeiten") ? <Link className="btn btn-strong" href="/inventar/neu">Gerät anlegen</Link> : null}</Head>
        <div className="flex flex-wrap gap-2 items-center"><div className="flex-1 min-w-[240px]"><LiveSearch value={sp.q} placeholder="Name, Nummer oder Seriennummer" /></div>
          <details className="relative"><summary className="btn list-none">Mehr</summary><div className="over absolute right-0 top-[52px] z-30 w-64 flex flex-col gap-1 !p-3">{[["/inventar/etiketten", "Etiketten drucken"], ...(can(me, "werte") ? [["/inventar/belege", "Rechnungen und Belege"]] : []), ["/inventar/sets", "Modelle, Sets und Zubehör"], ["/inventar/lizenzen", "Lizenzen und Abos"], ["/inventar/inventur", "Inventur"], ["/inventar/orte", "Lager und Lagerorte"], ...(can(me, "inventar.bearbeiten") ? [["/inventar/import", "Import und Export"]] : []), [archive ? "/inventar" : "/inventar?archiv=1&ansicht=liste", archive ? "Aktives Inventar" : "Archiv"]].map(([h, t]) => <Link key={h} href={h} className="py-2 px-3 rounded-lg no-underline font-semibold hover:bg-ground">{t}</Link>)}</div></details></div>
        <div className="flex gap-2 max-md:overflow-x-auto md:flex-wrap pb-1" role="group" aria-label="Kategorie"><Link className="chip" href={href({ k: undefined })} aria-current={sp.k ? undefined : "page"}>Alle</Link>{CATEGORY_NAMES.map((c) => <Link key={c} className="chip" href={href({ k: sp.k === c ? undefined : c })} aria-current={sp.k === c ? "page" : undefined}><span aria-hidden style={{ width: 18, height: 10, background: catColor(c) }} />{c}</Link>)}
          <span className="w-px bg-hair mx-1" />{STATUS.filter((s) => s !== "OFFLINE" && all.some((r) => r.state.status === s)).map((s) => <Link key={s} className="chip" href={href({ s: sp.s === s ? undefined : s })} aria-current={sp.s === s ? "page" : undefined}><span className="led" style={{ background: STATUS_COLOR[s] }} /><span className="st">{s}</span></Link>)}</div>
        {!all.length && !archive ? <Empty title="Noch kein Gerät im Inventar"><p>Lege dein erstes Gerät von Hand an, lies eine Rechnung ein oder importiere eine Liste.</p><div className="flex flex-wrap gap-2"><Link className="btn btn-main" href="/inventar/neu">Gerät anlegen</Link>{can(me, "werte") ? <Link className="btn" href="/inventar/belege">Rechnung einlesen</Link> : null}<Link className="btn" href="/inventar/import">CSV importieren</Link></div></Empty> : !rows.length ? <Empty title={archive ? "Das Archiv ist leer" : "Nichts gefunden"}>{archive ? null : "Ändere die Suche oder den Filter."}</Empty>
          : list ? <ItemTable values={can(me, "werte")} edit={can(me, "inventar.bearbeiten")} locations={locs.map((l) => [l.id, `${l.site}, ${l.name}`])} rows={rows.map((r) => ({ id: r.item.id, number: r.item.number, category: r.model.category, name: [r.model.manufacturer, r.model.name].filter(Boolean).join(" "), status: r.state.status, info: archive ? r.item.archivedReason ?? "" : r.state.info, place: [r.item.locationId && loc.get(r.item.locationId), r.item.caseId && cases.get(r.item.caseId)].filter(Boolean).join(", "), rest: can(me, "werte") && r.item.priceNet != null && r.item.purchaseDate ? depreciate(r.item.priceNet, r.item.purchaseDate, today(), r.item.depreciation as Method, r.item.depreciationYears).book : null, firmware: firmwareView(r.model, r.item.firmwareInstalled).text }))} />
            : <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(178px, 44%), 1fr))" }}>{rows.map((r) => <Link key={r.item.id} scroll={false} href={href({ g: r.item.id, reiter: undefined })} className="tile" aria-current={sel === r.item.id}><Tape cat={r.model.category}>{r.item.number}</Tape><Pic src={r.model.image} h={92} className="my-1" /><b className="font-semibold leading-tight">{[r.model.manufacturer, r.model.name].filter(Boolean).join(" ")}</b><ItemStat state={r.state} fs={14} /></Link>)}</div>}
      </div>
      {sel ? <ItemOverlay id={sel} me={me} tab={sp.reiter} close={href({ g: undefined, reiter: undefined })} here={href({ reiter: undefined })} /> : null}
    </div>
  );
}
