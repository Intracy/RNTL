import Link from "next/link";
import { notFound } from "next/navigation";
import { updateItem } from "@/actions/inventory";
import { Form } from "@/components/client";
import { OwnFields } from "@/components/item-fields";
import { Head, In } from "@/components/ui";
import { db } from "@/db";
import { loadItems } from "@/lib/availability";
import { caseOptions, invoiceOptions, locationOptions } from "@/lib/pick";
import { can, pageUser } from "@/lib/session";
export const metadata = { title: "Gerät bearbeiten" };
export default async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const me = await pageUser("inventar.bearbeiten"), { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound(); const [r] = await loadItems(db, { ids: [id] }); if (!r) notFound(); const v = can(me, "werte");
  return <div className="max-w-4xl flex flex-col gap-5"><Head title={`${r.item.number} bearbeiten`} info={[r.model.manufacturer, r.model.name].join(" ")}><Link className="btn" href={`/inventar/sets/${r.model.id}`}>Modelldaten bearbeiten</Link></Head><Form action={updateItem} submit="Speichern" className="over flex flex-col gap-5" buttons={<Link className="btn" href={`/inventar?g=${id}`}>Abbrechen</Link>}><input type="hidden" name="id" value={id} /><In label="Inventarnummer" name="number" defaultValue={r.item.number} required hint="Der QR-Code bleibt gleich, auch wenn du die Nummer änderst" /><OwnFields i={r.item} locations={await locationOptions()} cases={(await caseOptions()).filter(([c]) => c !== id)} values={v} invoices={v ? await invoiceOptions() : []} /></Form></div>;
}
