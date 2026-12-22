import Link from "next/link";
import { sql } from "drizzle-orm";
import { Head, Pic, Tape } from "@/components/ui";
import { db, items, modelParts, models } from "@/db";
import { catOrder, KIND_LABEL } from "@/lib/domain";
import { eur0, plural } from "@/lib/format";
import { can, pageUser } from "@/lib/session";
import { extraPartsOf, stockOf } from "@/lib/sqlbits";
export const metadata = { title: "Modelle und Sets" };
export default async function Sets() {
  const me = await pageUser("inventar.sehen"), rows = (await db.select({ m: models, n: stockOf, p: extraPartsOf }).from(models)).sort((a, b) => Number(b.m.kind === "set") - Number(a.m.kind === "set") || catOrder(a.m.category) - catOrder(b.m.category) || a.m.name.localeCompare(b.m.name));
  return <><Head title="Modelle, Sets und Zubehör" info="Links, Technik und Mietpreis gelten für alle Geräte eines Modells. Zubehör kommt automatisch mit auf die Packliste.">{can(me, "inventar.bearbeiten") ? <Link className="btn btn-strong" href="/inventar/neu">Neues Modell oder Set</Link> : null}</Head>
    <div className="card tbl-wrap !p-0"><table className="tbl"><thead><tr><th /><th>Modell</th><th>Kategorie</th><th>Art</th><th>Bestand</th><th>Teile dazu</th>{can(me, "angebote") ? <th>Tagespreis</th> : null}<th>Shop</th></tr></thead><tbody>{rows.map(({ m, n, p }) => <tr key={m.id}><td className="w-16"><Pic src={m.image} h={40} /></td><td><Link className="link" href={`/inventar/sets/${m.id}`}>{[m.manufacturer, m.name].filter(Boolean).join(" ")}</Link></td><td><Tape cat={m.category}>{m.category}</Tape></td><td>{KIND_LABEL[m.kind]}</td><td>{m.kind === "set" ? "–" : <span>{n}{m.minStock != null && n < m.minStock ? <b className="font-semibold">, unter Mindestbestand ({m.minStock})</b> : null}</span>}</td><td>{p ? plural(p, "Teil", "Teile") : "–"}</td>{can(me, "angebote") ? <td>{eur0(m.dayPrice)}</td> : null}<td>{m.shopVisible ? "Ja" : "Nein"}</td></tr>)}</tbody></table></div></>;
}
