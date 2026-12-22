import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { importVouchers, uploadReceipt } from "@/actions/inventory";
import { Act, Form } from "@/components/client";
import { Empty, Head } from "@/components/ui";
import { db, invoices } from "@/db";
import { aiReady } from "@/lib/ai";
import { dMid, eur, plural } from "@/lib/format";
import { sevdeskReady } from "@/lib/sevdesk";
import { pageUser } from "@/lib/session";
export const metadata = { title: "Belege" };
export default async function Belege() {
  await pageUser("werte"); const rows = await db.select().from(invoices).orderBy(sql`${invoices.state} = 'fertig'`, desc(invoices.createdAt)).limit(300);
  return <><Head title="Rechnungen und Belege" info="Aus einer Rechnung werden Geräte mit Preis, Datum und Abschreibung." >{sevdeskReady() ? <Act action={importVouchers}>Aus sevdesk holen</Act> : null}</Head>
    <Form action={uploadReceipt} submit="Beleg einlesen" className="over flex flex-col gap-4 max-w-3xl"><label className="field">Rechnung als PDF, Foto oder E-Rechnung<input className="in" type="file" name="file" accept="application/pdf,image/*,.xml,text/xml" required /><small>{aiReady() ? "E-Rechnungen liest Standby direkt aus, PDF und Fotos per KI-Erkennung." : "E-Rechnungen (XRechnung, ZUGFeRD) liest Standby direkt aus. Für PDF und Fotos trägst du die Werte von Hand ein, solange keine KI-Erkennung eingerichtet ist."}</small></label></Form>
    {rows.length ? <div className="card tbl-wrap !p-0"><table className="tbl"><thead><tr><th>Händler</th><th>Nummer</th><th>Datum</th><th className="!text-right">Netto</th><th>Quelle</th><th>Stand</th></tr></thead><tbody>{rows.map((r) => { const open = r.lines.filter((l) => !l.itemIds?.length).length; return <tr key={r.id}><td><Link className="link" href={`/inventar/belege/${r.id}`}>{r.dealer || "Noch ohne Händler"}</Link></td><td>{r.number || "–"}</td><td>{dMid(r.date)}</td><td className="text-right">{eur(r.net)}</td><td className="text-muted">{r.source}</td><td>{r.state === "fertig" ? "Erledigt" : <b className="font-semibold">{open ? plural(open, "Position offen", "Positionen offen") : "Prüfen"}</b>}</td></tr>; })}</tbody></table></div> : <Empty title="Noch keine Belege">Lade die erste Rechnung hoch. Das Original bleibt unverändert gespeichert.</Empty>}</>;
}
