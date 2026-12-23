import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { reportFound } from "@/actions/public";
import { Form } from "@/components/client";
import { Shell, Trap } from "@/components/public-shell";
import { Area, In, ItemStat, Pic, Stat, Tape } from "@/components/ui";
import { crew, db, files, items, models, projects, reservations } from "@/db";
import { loadItems } from "@/lib/availability";
import { CODE_RE, PROJECT_LED } from "@/lib/domain";
import { eur0, range } from "@/lib/format";
import { can, getMe } from "@/lib/session";
import { assignedTo } from "@/lib/sqlbits";
export const metadata = { title: "Gerät" };
/** Dieselbe Adresse, zwei Ansichten: ohne Anmeldung nur Modelldaten und Fundmeldung, mit Anmeldung Status und Packlisten. */
export default async function Geraet({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase(); if (!CODE_RE.test(code)) notFound();
  const [r] = await db.select({ i: items, m: models }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(eq(items.code, code)); if (!r) notFound();
  const { i, m } = r, me = await getMe(), staff = me && me.role !== "mietkunde" && can(me, "scan"), name = [m.manufacturer, m.name].filter(Boolean).join(" ");
  if (staff) {
    const [full] = await loadItems(db, { ids: [i.id] }), all = can(me, "projekte.sehen"), ps = await db.select({ p: projects, state: reservations.state }).from(reservations).innerJoin(projects, eq(projects.id, reservations.projectId)).where(and(eq(reservations.itemId, i.id), inArray(reservations.state, ["angefragt", "reserviert", "gepackt", "draussen"]), all ? undefined : assignedTo(me.id))).orderBy(asc(projects.startsOn));
    if (m.kind === "case" && can(me, "inventar.sehen") && !ps.length) redirect(`/inventar/case/${i.id}`);
    return <Shell right={can(me, "inventar.sehen") ? <Link className="link" href={`/inventar?g=${i.id}`}>Datensatz</Link> : <Link className="link" href="/projekte">Projekte</Link>}><div className="card flex items-center gap-5"><div className="w-28 flex-none"><Pic src={m.image} h={84} /></div><div><Tape cat={m.category} fs={17}>{i.number}</Tape><h1 className="mt-1" style={{ fontSize: 28 }}>{name}</h1><ItemStat state={full.state} /></div></div>
      <div className="flex flex-col gap-3 mt-4">{ps.map(({ p }, k) => <Link key={p.id} href={`/scan/${p.id}`} className={`${k ? "card" : "over"} no-underline flex items-center justify-between gap-4`}><span><b className="disp font-semibold text-[23px] block">{p.name}</b><span className="text-muted">{range(p.startsOn, p.endsOn)}</span><span className="block mt-1"><Stat s={PROJECT_LED[p.status].led} info={PROJECT_LED[p.status].label} /></span></span><b className="font-semibold">Packliste ›</b></Link>)}{ps.length ? null : <p className="card">Für dieses Gerät ist gerade keine Produktion geplant.</p>}</div>
      <div className="flex flex-wrap gap-2 mt-4"><Link className="btn btn-main" href="/scan">Nächstes scannen</Link><Link className="btn" href={`/care/schaden?code=${i.number}`}>Schaden melden</Link></div></Shell>;
  }
  if (i.archivedAt && i.archivedReason === "verkauft") notFound();
  const docs = await db.select().from(files).where(and(eq(files.entity, "modell"), eq(files.entityId, m.id), eq(files.isPublic, true), eq(files.kind, "handbuch"))), shop = (i.shopVisible ?? m.shopVisible) && !i.archivedAt, inside = m.kind === "case" ? await db.select({ name: models.name, maker: models.manufacturer }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(and(eq(items.caseId, i.id), isNull(items.archivedAt), eq(models.shopVisible, true))) : [];
  const rows = ([...Object.entries(m.specs), ["Mount", m.mount], ["Gewicht", m.weightG ? `${(m.weightG / 1000).toLocaleString("de-DE")} kg` : null], ["Dabei", i.includes || m.includes], ["Inhalt", inside.map((x) => x.name).join(", ")], ["Miete", shop && (i.dayPrice ?? m.dayPrice) ? `${eur0(i.dayPrice ?? m.dayPrice)} netto pro Tag` : null], ["Kaution", shop && m.deposit ? eur0(m.deposit) : null]] as [string, string | null][]).filter(([, v]) => v);
  return <Shell right={<Link className="link" href={`/login?weiter=/${code}`}>Anmelden</Link>}><div className="py-4"><Pic src={m.image} alt={name} h={230} /></div><section className="over flex flex-col gap-4"><div><Tape cat={m.category} fs={18}>{i.number} {m.kind === "case" ? "Case" : m.category}</Tape><h1 className="mt-2">{name}</h1>{m.description ? <p className="mt-2 text-muted">{m.description}</p> : null}</div>{rows.length ? <div className="kv">{rows.flatMap(([a, b]) => [<span key={a}>{a}</span>, <span key={a + "v"}>{b}</span>])}</div> : null}<div className="flex flex-wrap gap-4">{m.manufacturerUrl ? <a className="link" href={m.manufacturerUrl} rel="noreferrer">Herstellerseite</a> : null}{m.supportUrl ? <a className="link" href={m.supportUrl} rel="noreferrer">Support</a> : null}{m.manualUrl ? <a className="link" href={m.manualUrl} rel="noreferrer">Handbuch</a> : null}{docs.map((d) => <a key={d.id} className="link" href={`/api/files/${d.id}`}>{d.name}</a>)}</div>{shop ? <Link className="btn btn-main" href={`/shop?dazu=${m.id}`}>Dieses Gerät mieten</Link> : null}
    <div className="border-t border-hair pt-4"><h2>Gefunden?</h2><p className="text-muted mt-1">Schreib dem Besitzer. Er sieht deine Nachricht sofort, eine Anmeldung brauchst du nicht.</p><details className="mt-3"><summary className="btn w-full list-none">Nachricht schreiben</summary><Form action={reportFound} submit="Absenden" className="flex flex-col gap-4 mt-4" reset><input type="hidden" name="code" value={code} /><Trap /><Area label="Wo hast du es gefunden?" name="message" required /><In label="Wie erreichen wir dich?" name="contact" placeholder="E-Mail oder Telefon" required /></Form></details></div></section></Shell>;
}
