import Link from "next/link";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { signOut } from "@/actions/users";
import { Act } from "@/components/client";
import { Shell } from "@/components/public-shell";
import { ShopClient, type ShopItem } from "@/components/shop";
import { Empty } from "@/components/ui";
import { contacts, db, models, offers, projects } from "@/db";
import { availability } from "@/lib/availability";
import { catOrder } from "@/lib/domain";
import { addDays, range, today } from "@/lib/format";
import { getMe } from "@/lib/session";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "Rental", robots: { index: true } };
const D = /^\d{4}-\d\d-\d\d$/;
/** Der Shop bekommt nur freigegebene Felder: keine Seriennummern, Einkaufspreise, Lagerorte oder Projektnamen. */
export default async function Shop({ searchParams }: { searchParams: Promise<{ von?: string; bis?: string; dazu?: string }> }) {
  const s = await getSettings(), me = await getMe(), sp = await searchParams, t = today(), from = sp.von && D.test(sp.von) && sp.von >= t ? sp.von : addDays(t, 14), to = sp.bis && D.test(sp.bis) && sp.bis >= from ? sp.bis : addDays(from, 2), [c] = me?.contactId ? await db.select().from(contacts).where(eq(contacts.id, me.contactId)) : [];
  const av = await availability(db, from, to), shown = (await db.select().from(models).where(eq(models.shopVisible, true))).filter((m) => m.kind === "set" || av.get(m.id)?.total).sort((a, b) => catOrder(a.category) - catOrder(b.category) || a.name.localeCompare(b.name));
  const list: ShopItem[] = shown.map((m) => ({ id: m.id, name: [m.manufacturer, m.name].filter(Boolean).join(" "), category: m.category, image: m.image, info: m.description || m.includes, dayPrice: m.dayPrice ?? 0, weekPrice: m.weekPrice, deposit: m.deposit ?? 0, free: m.kind === "set" ? 1 : Math.max(0, av.get(m.id)?.free ?? 0) }));
  const mine = me?.contactId ? await db.select({ p: projects }).from(projects).where(and(eq(projects.contactId, me.contactId), notInArray(projects.status, ["abgesagt"]))).orderBy(desc(projects.startsOn)).limit(8) : [], off = mine.length ? await db.select().from(offers).where(inArray(offers.projectId, mine.map((x) => x.p.id))) : [];
  return <Shell wide extra=" rental" right={<nav className="flex flex-wrap items-center gap-4"><Link href="/mietbedingungen">Mietbedingungen</Link>{me ? me.role === "mietkunde" ? <><Link href="/konto">Konto</Link><Act action={signOut}>Abmelden</Act></> : <Link className="btn" href="/">Zur Verwaltung</Link> : <Link className="btn" href="/login?weiter=/shop">Anmelden</Link>}</nav>}>
    <h1 style={{ fontSize: "clamp(36px, 5vw, 58px)", maxWidth: 760 }}>{s.shopTitle}</h1>{c ? <p className="mt-3 text-muted">Hallo {c.person || c.name}{c.discountPct ? `, du siehst deine eigenen Preise mit ${c.discountPct} % Nachlass.` : "."}</p> : null}
    {mine.length ? <details className="card mt-6"><summary className="font-semibold">Deine Anfragen und Mieten</summary><div className="rows mt-3">{mine.map(({ p }) => { const o = off.filter((x) => x.projectId === p.id && ["gesendet", "angenommen"].includes(x.status)).at(-1); return <div key={p.id} className="py-2.5 flex justify-between gap-3"><span>{range(p.startsOn, p.endsOn, true)}<span className="text-muted block">{p.number}</span></span>{o ? <Link className="link" href={`/a/${o.code}`}>{o.status === "gesendet" ? "Angebot ansehen" : "Angenommen"}</Link> : <span className="text-muted">{p.status === "anfrage" ? "Wird geprüft" : p.status === "live" ? "Bei dir" : "Bestätigt"}</span>}</div>; })}</div></details> : null}
    {s.shopOpen ? list.length ? <ShopClient items={list} from={from} to={to} today={t} scale={s.scale} discount={c?.discountPct ?? 0} depositPct={c?.depositPct ?? 100} known={!!c} holdHours={s.holdHours} add={sp.dazu} /> : <div className="mt-8"><Empty title="Der Katalog wird gerade eingerichtet">Schau bald wieder vorbei.</Empty></div> : <div className="mt-8"><Empty title="Gerade nehmen wir keine Anfragen an">Schreib uns gern direkt{s.email ? ` an ${s.email}` : ""}.</Empty></div>}</Shell>;
}
