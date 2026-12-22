import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { crew, db } from "@/db";
import { json, route } from "@/lib/api";
import { scan } from "@/lib/availability";
import { SCAN_BATCH_LIMIT } from "@/lib/scan-queue";
import { can, need } from "@/lib/session";

const body = z.object({ projectId: z.uuid(), scans: z.array(z.object({ eventId: z.uuid(), code: z.string().max(300), mode: z.enum(["packen", "ausgabe", "rueckgabe"]), at: z.iso.datetime(), returned: z.number().int().min(0).optional() })).max(SCAN_BATCH_LIMIT) });
/** Gleicht Scans ab, die ohne Netz entstanden sind. Jede Kennung wird nur einmal gebucht. */
export const POST = route(async (req) => {
  const me = await need("scan"), d = body.safeParse(await req.json().catch(() => null));
  if (!d.success) return json({ fehler: "Ungültige Daten" }, 400);
  if (!can(me, "projekte.sehen") && !(await db.select({ id: crew.id }).from(crew).where(and(eq(crew.projectId, d.data.projectId), eq(crew.userId, me.id)))).length) return json({ fehler: "Du bist für diese Produktion nicht eingeteilt." }, 403);
  const out = [];
  for (const s of d.data.scans) out.push({ eventId: s.eventId, ...(await scan(d.data.projectId, s.code, s.mode, me, { eventId: s.eventId, at: new Date(Math.min(Date.parse(s.at), Date.now())), returned: s.returned })) });
  return json({ ergebnisse: out });
});
