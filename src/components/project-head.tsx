import Link from "next/link";
import { setProjectStatus } from "@/actions/projects";
import type { contacts, projects } from "@/db";
import { PROJECT_LED } from "@/lib/domain";
import { range } from "@/lib/format";
import { can, type Me } from "@/lib/session";
import { Act } from "./client";
import { Stat, Tabs } from "./ui";
export function ProjectHead({ p, c, me, tab, children }: { p: typeof projects.$inferSelect; c: typeof contacts.$inferSelect | null; me: Me; tab: string; children?: React.ReactNode }) {
  const edit = can(me, "projekte.bearbeiten"), b = `/projekte/${p.id}`, s = PROJECT_LED[p.status];
  return <><header className="flex flex-wrap justify-between gap-4"><div><h1>{p.name}</h1><p className="text-muted mt-1">{[range(p.startsOn, p.endsOn, true), p.venue, c?.name, p.number].filter(Boolean).join(", ")}</p><div className="mt-2"><Stat s={s.led} info={s.label} size={14} fs={18} /></div></div>
    <div className="flex flex-wrap gap-2 items-start">{children}{edit && p.status === "anfrage" ? <Act action={setProjectStatus} data={{ id: p.id, to: "geplant" }} className="btn btn-main">Fest reservieren</Act> : null}{edit && p.status === "abgesagt" ? <Act action={setProjectStatus} data={{ id: p.id, to: "geplant" }}>Wieder aufnehmen</Act> : null}{edit && p.status === "zurueck" ? <Act action={setProjectStatus} data={{ id: p.id, to: "fertig" }} className="btn btn-main">Abschließen</Act> : null}{can(me, "scan") && ["geplant", "bereit"].includes(p.status) ? <><Link className="btn btn-strong" href={`/scan/${p.id}?modus=packen`}>Packen</Link><Link className="btn btn-live" href={`/scan/${p.id}?modus=ausgabe`}>Auf LIVE schalten</Link></> : null}{can(me, "scan") && p.status === "live" ? <Link className="btn btn-main" href={`/scan/${p.id}?modus=rueckgabe`}>Rückgabe</Link> : null}</div></header>
    <Tabs label="Bereiche der Produktion" items={[{ href: b, text: "Packliste", on: tab === "liste" }, ...(can(me, "angebote") ? [{ href: `${b}/angebot`, text: "Angebot", on: tab === "angebot" }] : []), ...(can(me, "projekte.sehen") ? [{ href: `${b}/team`, text: "Team und Zumietung", on: tab === "team" }] : []), { href: `${b}/details`, text: "Details und Listen", on: tab === "details" }]} /></>;
}
