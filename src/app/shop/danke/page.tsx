import Link from "next/link";
import { Shell } from "@/components/public-shell";
import { getSettings } from "@/lib/settings";
import { ClearCart } from "./clear";
export const metadata = { title: "Danke" };
export default async function Danke({ searchParams }: { searchParams: Promise<{ nr?: string }> }) { const nr = (await searchParams).nr?.replace(/[^\w-]/g, "").slice(0, 20), s = await getSettings(); return <Shell extra=" rental"><ClearCart /><section className="over flex flex-col gap-4"><h1>Deine Anfrage ist da</h1><p className="text-[17px]">{nr ? `Sie hat die Nummer ${nr}. ` : ""}Die Geräte sind {s.holdHours} Stunden für dich vorgemerkt. Du bekommst eine E-Mail, sobald wir geprüft haben, ob alles passt.</p><Link className="btn self-start" href="/shop">Zurück zum Katalog</Link></section></Shell>; }
