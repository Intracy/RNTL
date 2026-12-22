"use client";
import Link from "next/link";
import { useState } from "react";
import { bulkItems } from "@/actions/inventory";
import { eur0 } from "@/lib/format";
import type { Status } from "@/lib/domain";
import { Form } from "./client";
import { Stat, Tape } from "./ui";
type Row = { id: string; number: string; category: string; name: string; status: Status; info: string; place: string; rest: number | null; firmware: string };
type Key = "number" | "name" | "status" | "place" | "rest";
export function ItemTable({ rows, values, edit, locations }: { rows: Row[]; values: boolean; edit: boolean; locations: [string, string][] }) {
  const [sel, set] = useState<Set<string>>(new Set()), [sort, setSort] = useState<{ k: Key; d: 1 | -1 } | null>(null), [move, setMove] = useState(false);
  const shown = sort ? [...rows].sort((a, b) => (sort.k === "rest" ? (a.rest ?? -1) - (b.rest ?? -1) : String(a[sort.k]).localeCompare(String(b[sort.k]), "de", { numeric: true })) * sort.d) : rows;
  const th = (k: Key, t: string) => <th aria-sort={sort?.k === k ? (sort.d > 0 ? "ascending" : "descending") : "none"}><button type="button" className="font-semibold" style={{ textDecoration: sort?.k === k ? "underline" : undefined }} onClick={() => setSort((s) => ({ k, d: s?.k === k && s.d === 1 ? -1 : 1 }))}>{t}</button></th>;
  const toggle = (id: string) => set((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }), ids = [...sel].join(",");
  return (
    <div className="flex flex-col gap-3 pb-24">
      <div className="card tbl-wrap !p-0"><table className="tbl"><thead><tr><th className="w-10"><input type="checkbox" aria-label="Alle auswählen" checked={sel.size > 0 && sel.size === rows.length} onChange={(e) => set(new Set(e.target.checked ? rows.map((r) => r.id) : []))} /></th>{th("number", "Nummer")}{th("name", "Gerät")}{th("status", "Status")}{th("place", "Ort")}{values ? th("rest", "Restwert") : null}<th>Firmware</th></tr></thead>
        <tbody>{shown.map((r) => <tr key={r.id} style={sel.has(r.id) ? { background: "var(--over)" } : {}}><td><input type="checkbox" aria-label={`${r.number} auswählen`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td><td><Tape cat={r.category}>{r.number}</Tape></td><td><Link href={`/inventar?g=${r.id}`} className="font-semibold no-underline hover:underline">{r.name}</Link></td><td><Stat s={r.status} info={r.info} /></td><td>{r.place}</td>{values ? <td>{r.rest == null ? "–" : r.rest === 0 ? "abgeschrieben" : eur0(r.rest)}</td> : null}<td className="text-muted">{r.firmware}</td></tr>)}</tbody></table></div>
      {sel.size ? <section aria-label="Auswahl bearbeiten" className="over fixed z-40 left-1/2 -translate-x-1/2 bottom-5 max-md:bottom-28 !p-3 flex flex-wrap items-center gap-2 max-w-[calc(100vw-24px)]"><b className="px-2 font-semibold">{sel.size} ausgewählt</b><Link className="btn btn-main" href={`/projekte/neu?geraete=${ids}`}>Auf Packliste setzen</Link><Link className="btn" href={`/inventar/etiketten?ids=${ids}`}>Etiketten drucken</Link>
        {edit ? move ? <Form action={bulkItems} submit="Umlagern" submitClass="btn btn-strong" className="flex gap-2">{[...sel].map((i) => <input key={i} type="hidden" name="id" value={i} />)}<select name="locationId" className="in !w-auto" aria-label="Neuer Lagerort">{locations.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Form> : <button type="button" className="btn" onClick={() => setMove(true)}>Lagerort ändern</button> : null}
        <a className="btn" href={`/api/export?ids=${ids}`}>Exportieren</a>{values ? <a className="btn" href={`/api/pdf/diebstahl/${ids}`} target="_blank">Diebstahlmappe</a> : null}</section> : null}
    </div>
  );
}
