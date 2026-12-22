import Link from "next/link";
import { createItem } from "@/actions/inventory";
import { Form } from "@/components/client";
import { ModelFields, OwnFields } from "@/components/item-fields";
import { NewItemMode } from "@/components/new-item";
import { Head, In, Sel } from "@/components/ui";
import { caseOptions, invoiceOptions, locationOptions, modelOptions } from "@/lib/pick";
import { can, pageUser } from "@/lib/session";
export const metadata = { title: "Gerät anlegen" };
export default async function Neu({ searchParams }: { searchParams: Promise<{ modell?: string }> }) {
  const me = await pageUser("inventar.bearbeiten"), v = can(me, "werte"), sp = await searchParams, ms = await modelOptions();
  return <div className="max-w-4xl flex flex-col gap-5"><Head title="Gerät anlegen" info={v ? <>Du hast eine Rechnung? <Link className="link" href="/inventar/belege">Beleg einlesen</Link>, dann füllt Standby Preis und Datum aus.</> : undefined} />
    <Form action={createItem} className="over flex flex-col gap-5" buttons={<><button className="btn btn-main" name="then" value="etikett">Speichern und Etikett drucken</button><button className="btn" name="then" value="">Ohne Etikett speichern</button></>}>
      <NewItemMode hasModels={ms.length > 0} start={!!sp.modell} existing={<Sel label="Modell" name="modelId" defaultValue={sp.modell} options={ms} />} fresh={<ModelFields prices={can(me, "angebote")} />} />
      <div className="border-t border-hair pt-5 flex flex-col gap-4"><h3>Dieses Exemplar</h3><div className="grid sm:grid-cols-2 gap-4"><In label="Inventarnummer" name="number" placeholder="Vergibt Standby automatisch" /><In label="Anzahl Exemplare" name="count" inputMode="numeric" defaultValue={1} hint="Legt mehrere gleiche Geräte auf einmal an" /></div><OwnFields locations={await locationOptions()} cases={await caseOptions()} values={v} invoices={v ? await invoiceOptions() : []} /></div>
    </Form></div>;
}
