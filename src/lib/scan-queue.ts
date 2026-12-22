import type { ScanMode } from "./availability";
import type { ReservationState } from "./domain";

export type Job = { eventId: string; code: string; mode: ScanMode; at: string; returned?: number; returnedTotal?: number };
export type Progress = Record<string, { state: ReservationState; returned: number }>;
type Row = Progress[string] & { id: string; itemId: string; caseId: string | null; code: string; number: string; qty: number; blocked: string | null };
export const RANK: Record<ReservationState, number> = { angefragt: 0, reserviert: 0, gepackt: 1, draussen: 2, zurueck: 3 };
export const GOAL: Record<ScanMode, ReservationState> = { packen: "gepackt", ausgabe: "draussen", rueckgabe: "zurueck" };

export function applyScan(progress: Progress, hits: Row[], job: Job) {
  if (job.mode !== "rueckgabe" && hits.some((r) => r.blocked)) return;
  for (const row of hits) {
    const prev = progress[row.id] ?? row;
    if (job.mode === "rueckgabe") {
      if (prev.state !== "draussen") continue;
      const back = job.returnedTotal ?? (prev.returned + (job.returned ?? row.qty));
      const returned = Math.min(row.qty, Math.max(prev.returned, back));
      progress[row.id] = { state: returned === row.qty ? "zurueck" : "draussen", returned };
    } else if (RANK[prev.state] < RANK[GOAL[job.mode]]) {
      progress[row.id] = { state: GOAL[job.mode], returned: 0 };
    }
  }
}

export function replayScans(rows: Row[], jobs: Job[]) {
  const progress: Progress = {};
  for (const j of jobs) {
    const item = rows.find((r) => r.code === j.code || r.number === j.code);
    if (item) applyScan(progress, [item, ...rows.filter((r) => r.caseId === item.itemId)], j);
  }
  return progress;
}

export function missingParts(lines: { id: string; qty: number }[], rows: { lineId: string; qty: number }[]) {
  const got = new Map<string, number>();
  for (const r of rows) got.set(r.lineId, (got.get(r.lineId) ?? 0) + r.qty);
  return lines.reduce((n, l) => n + Math.max(0, l.qty - (got.get(l.id) ?? 0)), 0);
}

export const SCAN_BATCH_LIMIT = 500;
export function* scanBatches(jobs: Job[]) {
  for (let i = 0; i < jobs.length; i += SCAN_BATCH_LIMIT) yield jobs.slice(i, i + SCAN_BATCH_LIMIT);
}
