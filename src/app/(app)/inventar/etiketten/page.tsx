import Link from "next/link";
import { LabelPrinter } from "@/components/label-printer";
import { Empty, Head } from "@/components/ui";
import { db } from "@/db";
import { loadItems } from "@/lib/availability";
import { plural } from "@/lib/format";
import { pageUser } from "@/lib/session";
import { baseUrl, getSettings } from "@/lib/settings";
export const metadata = { title: "Etiketten" };
export default async function Labels({ searchParams }: { searchParams: Promise<{ ids?: string; alle?: string }> }) {
  await pageUser("inventar.sehen"); const sp = await searchParams, ids = sp.ids?.split(",").filter((i) => /^[0-9a-f-]{36}$/.test(i)), all = await loadItems(db, ids ? { ids } : {}), rows = ids || sp.alle ? all : all.filter((r) => !r.item.labeledAt), base = baseUrl(await getSettings()), local = /localhost|127\.0|\.local|192\.168|^http:\/\/\d/.test(base);
  return <><Head title="Etiketten drucken" info={rows.length ? `${plural(rows.length, "Etikett wartet", "Etiketten warten")}, nach Rolle sortiert. So wechselst du jede Rolle nur einmal.` : undefined}>{ids ? <Link className="btn" href="/inventar/etiketten">Alle ohne Etikett</Link> : sp.alle ? null : <Link className="btn" href="/inventar/etiketten?alle=1">Auch schon beklebte</Link>}</Head>
    {local ? <p className="note"><b className="font-semibold">Noch nicht drucken:</b> In den Codes steht gerade {base}. Trage zuerst unter Setup deine feste Adresse ein, denn sie steht danach auf jedem Aufkleber.</p> : base.length > 19 ? <p className="note">Tipp: Je kürzer deine Domain, desto gröber und besser lesbar wird der QR-Code. Ideal sind höchstens 11 Zeichen samt Endung.</p> : null}
    {rows.length ? <LabelPrinter rows={rows.map((r) => ({ id: r.item.id, number: r.item.number, name: r.model.name, cable: r.model.category === "Kabel", big: r.model.kind === "case" }))} /> : <Empty title="Alles beklebt">Neue Geräte erscheinen hier automatisch, bis ihr Etikett gedruckt ist.</Empty>}</>;
}
