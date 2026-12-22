import { timingSafeEqual } from "node:crypto";
import { and, asc, gte, notInArray } from "drizzle-orm";
import { db, projects } from "@/db";
import { PROJECT_LED } from "@/lib/domain";
import { addDays, today } from "@/lib/format";
import { sha256 } from "@/lib/ids";
import { baseUrl, loadSettings } from "@/lib/settings";
export const dynamic = "force-dynamic";
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
const fold = (l: string) => { const out: string[] = []; let cur = ""; for (const ch of l) { if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ch; } else cur += ch; } return [...out, cur].join("\r\n "); };
/** Kalender-Abo aller Produktionen für Apple Kalender, Google und Outlook. */
export async function GET(_r: Request, { params }: { params: Promise<{ token: string }> }) {
  const t = (await params).token.replace(/\.ics$/, ""), s = await loadSettings();
  if (!s.calendarToken || !timingSafeEqual(Buffer.from(sha256(t)), Buffer.from(sha256(s.calendarToken)))) return new Response("Nicht gefunden", { status: 404 });
  const rows = await db.select().from(projects).where(and(gte(projects.endsOn, addDays(today(), -90)), notInArray(projects.status, ["abgesagt"]))).orderBy(asc(projects.startsOn)), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const ev = rows.flatMap((p) => ["BEGIN:VEVENT", `UID:${p.id}@standby`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${p.startsOn.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDays(p.endsOn, 1).replace(/-/g, "")}`, `SUMMARY:${esc(`${PROJECT_LED[p.status].led}: ${p.name}`)}`, ...(p.venue ? [`LOCATION:${esc(p.venue)}`] : []), `URL:${baseUrl(s)}/projekte/${p.id}`, "END:VEVENT"]);
  return new Response(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Standby//Produktionen//DE", `X-WR-CALNAME:${esc(`standby. ${s.company}`)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", ...ev, "END:VCALENDAR", ""].map(fold).join("\r\n"), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900" } });
}
