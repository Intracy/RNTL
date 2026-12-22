import { asc, sql } from "drizzle-orm";
import { deleteLocation, saveLocation } from "@/actions/inventory";
import { Act, Form } from "@/components/client";
import { Empty, Head, In } from "@/components/ui";
import { db, items, locations } from "@/db";
import { plural } from "@/lib/format";
import { can, pageUser } from "@/lib/session";
import { itemsAt } from "@/lib/sqlbits";
export const metadata = { title: "Lagerorte" };
export default async function Orte() {
  const me = await pageUser("inventar.sehen"), edit = can(me, "inventar.bearbeiten"), rows = await db.select({ l: locations, n: itemsAt }).from(locations).orderBy(asc(locations.site), asc(locations.name)), sites = [...new Set(rows.map((r) => r.l.site))];
  return <div className="split"><div className="flex flex-col gap-4"><Head title="Lager und Lagerorte" info="Zwischen Lagern bewegst du Geräte in der Listenansicht über „Lagerort ändern“." />{sites.length ? sites.map((s) => <section key={s} className="card"><h3>{s}</h3><div className="rows mt-2">{rows.filter((r) => r.l.site === s).map(({ l, n }) => <div key={l.id} className="py-2.5 flex justify-between gap-3"><span>{l.name}</span><span className="flex gap-4 text-muted">{plural(n, "Gerät", "Geräte")}{edit && !n ? <Act action={deleteLocation} data={{ id: l.id }} className="link">Löschen</Act> : null}</span></div>)}</div></section>) : <Empty title="Noch keine Lagerorte">Lege Regale, Schubladen oder ein zweites Lager an.</Empty>}</div>{edit ? <aside className="over"><h2>Neuer Lagerort</h2><Form action={saveLocation} submit="Anlegen" className="flex flex-col gap-4 mt-4" reset><In label="Ort" name="name" placeholder="Regal 2" required /><In label="Lager" name="site" placeholder="Hauptlager" list="lager" /><datalist id="lager">{sites.map((s) => <option key={s} value={s} />)}</datalist></Form></aside> : null}</div>;
}
