import { and, eq, gte } from "drizzle-orm";
import { crew, db, handovers, offers, projects } from "@/db";
import { download, json, route } from "@/lib/api";
import { handoverPdf, insurancePdf, offerPdf, packPdf, theftPdf, valuePdf } from "@/lib/pdf";
import { can, need, type Me } from "@/lib/session";

const UUID = /^[0-9a-f-]{36}$/;
const mayProject = async (me: Me, id: string) => can(me, "projekte.sehen") || !!(await db.select({ id: crew.id }).from(crew).where(and(eq(crew.projectId, id), eq(crew.userId, me.id), gte(crew.endsOn, "2000-01-01")))).length;
export const GET = route(async (_req, { params }: { params: Promise<{ kind: string; id: string }> }) => {
  const { kind, id } = await params, no = () => json({ fehler: "Nicht gefunden" }, 404), pdf = (b: Uint8Array | null, name: string) => (b ? download(b, "application/pdf", `${name}.pdf`) : no());
  // Der Kunde öffnet sein Angebot ohne Anmeldung, nur mit der geheimen Kennung.
  if (kind === "angebot") { const [o] = await db.select().from(offers).where(eq(offers.code, id)); if (!o) return no(); if (o.status === "entwurf") await need("angebote"); return pdf(await offerPdf(o), `Angebot ${o.number}`); }
  const me = await need();
  if (kind === "diebstahl") { await need("werte"); const ids = id.split(",").filter((i) => UUID.test(i)); return ids.length ? pdf(await theftPdf(ids), "Diebstahlmappe") : no(); }
  if (kind === "versicherung") { await need("werte"); return pdf(await insurancePdf(), "Inventarliste Versicherung"); }
  if (!UUID.test(id)) return no();
  if (kind === "protokoll") { const [h] = await db.select().from(handovers).where(eq(handovers.id, id)); return h && (await mayProject(me, h.projectId)) ? pdf(await handoverPdf(id), "Protokoll") : no(); }
  const [p] = await db.select().from(projects).where(eq(projects.id, id)); if (!p || !(await mayProject(me, id))) return no();
  if (kind === "packliste") return pdf(await packPdf(id), `Packliste ${p.name}`);
  if (kind === "wertliste" || kind === "zollliste") { await need("werte"); return pdf(await valuePdf(id, kind === "zollliste"), `${kind === "zollliste" ? "Zollliste" : "Wertliste"} ${p.name}`); }
  return no();
});
