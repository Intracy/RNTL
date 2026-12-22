import { asc } from "drizzle-orm";
import { createProject } from "@/actions/projects";
import { Form } from "@/components/client";
import { ProjectFields } from "@/components/project-fields";
import { Head, Sel, Tape } from "@/components/ui";
import { db, templates } from "@/db";
import { loadItems } from "@/lib/availability";
import { addDays, plural, today } from "@/lib/format";
import { contactOptions } from "@/lib/pick";
import { parentOptions } from "@/lib/projects";
import { pageUser } from "@/lib/session";
export const metadata = { title: "Produktion anlegen" };
export default async function Neu({ searchParams }: { searchParams: Promise<{ geraete?: string; kontakt?: string; teil?: string; kopie?: string }> }) {
  await pageUser("projekte.bearbeiten"); const sp = await searchParams, ids = sp.geraete?.split(",").filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 200) ?? [], picked = await loadItems(db, { ids }), t = await db.select().from(templates).orderBy(asc(templates.name));
  return <div className="max-w-3xl flex flex-col gap-5"><Head title="Produktion anlegen" info={picked.length ? `${plural(picked.length, "Gerät kommt", "Geräte kommen")} gleich auf die Packliste.` : undefined} />{picked.length ? <div className="flex flex-wrap gap-2">{picked.map((r) => <Tape key={r.item.id} cat={r.model.category}>{r.item.number} {r.model.name}</Tape>)}</div> : null}
    <Form action={createProject} className="over flex flex-col gap-4" buttons={<><button className="btn btn-main" name="next" value="">Anlegen</button><button className="btn" name="next" value="briefing">Anlegen und Packliste aus Briefing</button></>}>{picked.map((r) => <input key={r.item.id} type="hidden" name="item" value={r.item.id} />)}{sp.kopie ? <input type="hidden" name="copyId" value={sp.kopie} /> : null}
      <ProjectFields p={{ startsOn: addDays(today(), 7), endsOn: addDays(today(), 7), contactId: sp.kontakt, parentId: sp.teil }} contacts={await contactOptions()} parents={await parentOptions()} />
      <div className="grid sm:grid-cols-2 gap-4"><Sel label="Reservierung" name="mode" options={[["fest", "Fest reservieren"], ["anfrage", "Nur vormerken, Zusage fehlt noch"]]} />{t.length ? <Sel label="Packliste aus Vorlage" name="templateId" options={[["", "Leer beginnen"], ...t.map((x) => [x.id, x.name] as [string, string])]} /> : null}</div></Form></div>;
}
