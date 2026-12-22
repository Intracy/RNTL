import { asc, eq } from "drizzle-orm";
import { ScanBoard, type ScanRow } from "@/components/scan-board";
import { Tabs } from "@/components/ui";
import { db, items, locations, models, projectLines, reservations } from "@/db";
import type { ScanMode } from "@/lib/availability";
import { catOrder } from "@/lib/domain";
import { range } from "@/lib/format";
import { loadProject } from "@/lib/projects";
import { missingParts } from "@/lib/scan-queue";
import { can } from "@/lib/session";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "Scannen" };
export default async function ScanProject({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ modus?: string }> }) {
  const { id } = await params, m = (await searchParams).modus, { me, project: p } = await loadProject(id), mode: ScanMode = m === "ausgabe" || m === "rueckgabe" || m === "packen" ? m : p.status === "live" ? "rueckgabe" : p.status === "bereit" ? "ausgabe" : "packen", s = await getSettings();
  const rows: ScanRow[] = (await db.select({ r: reservations, i: items, m: models, l: locations.name }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).innerJoin(models, eq(models.id, items.modelId)).leftJoin(locations, eq(locations.id, items.locationId)).where(eq(reservations.projectId, id)).orderBy(asc(items.number))).sort((a, b) => catOrder(a.m.category) - catOrder(b.m.category)).map(({ r, i, m, l }) => ({ id: r.id, lineId: r.lineId, itemId: i.id, number: i.number, code: i.code, serial: i.serial, rfid: i.rfid, caseId: i.caseId, name: [m.manufacturer, m.name].filter(Boolean).join(" "), category: m.category, image: m.image, qty: r.qty, returned: r.returnedQty, state: r.state, place: l ?? "", blocked: i.archivedAt || i.base === "offline" ? "Nicht im Einsatz" : i.base === "service" ? i.baseNote || "Gesperrt" : null, bulk: m.kind === "menge" }));
  const lines = await db.select({ id: projectLines.id, qty: projectLines.qty }).from(projectLines).where(eq(projectLines.projectId, id));
  const h = (x: string) => `/scan/${id}?modus=${x}`;
  return <><Tabs label="Was möchtest du tun?" items={[{ href: h("packen"), text: "Packen", on: mode === "packen" }, { href: h("ausgabe"), text: "Ausgabe", on: mode === "ausgabe" }, { href: h("rueckgabe"), text: "Rückgabe", on: mode === "rueckgabe" }]} /><ScanBoard key={id + mode} project={{ id, missing: missingParts(lines, rows), live: p.status === "live", name: p.name, when: [range(p.startsOn, p.endsOn), p.venue].filter(Boolean).join(", ") }} rows={rows} mode={mode} sound={s.sound} moments={s.moments} canCare={can(me, "care")} /></>;
}
