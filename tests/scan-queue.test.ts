import { describe, expect, it } from "vitest";
import { missingParts, replayScans, scanBatches, type Job } from "@/lib/scan-queue";

const row = { id: "r", itemId: "i", number: "KB-1", code: "KABEL", caseId: null, blocked: null, state: "draussen" as const, qty: 6, returned: 0 };
const job = (returned: number): Job => ({ eventId: crypto.randomUUID(), code: row.code, mode: "rueckgabe", at: new Date().toISOString(), returned });

describe("Offline-Scans", () => {
  it("behält Teilrückgaben und addiert sie zum Serverstand", () => {
    expect(replayScans([row], [job(4)]).r).toEqual({ state: "draussen", returned: 4 });
    expect(replayScans([{ ...row, returned: 1 }], [job(2), job(1)]).r).toEqual({ state: "draussen", returned: 4 });
    expect(replayScans([row], [job(4), job(2)]).r).toEqual({ state: "zurueck", returned: 6 });
    expect(replayScans([{ ...row, returned: 4 }], [{ ...job(4), returnedTotal: 4 }]).r.returned).toBe(4);
  });
  it("bucht beim Wiederladen eines Cases keine gesperrten Geräte", () => {
    const box = { ...row, state: "reserviert" as const };
    const child = { ...box, id: "b", itemId: "c", code: "CAM", caseId: box.itemId, blocked: "SERVICE" };
    expect(replayScans([box, child], [{ ...job(1), mode: "ausgabe" }])).toEqual({});
  });
  it("teilt große Warteschlangen ohne Verluste in geordnete Pakete", () => {
    const jobs = Array.from({ length: 1001 }, () => job(1));
    const batches = [...scanBatches(jobs)];
    expect(batches.map((b) => b.length)).toEqual([500, 500, 1]);
    expect(batches.flat()).toEqual(jobs);
  });
  it("zählt fehlende Teile auch bei Überhang auf einer anderen Zeile", () => {
    const lines = [{ id: "a", qty: 1 }, { id: "b", qty: 1 }];
    expect(missingParts(lines, [{ lineId: "a", qty: 2 }])).toBe(1);
    expect(missingParts(lines, lines.map((l) => ({ lineId: l.id, qty: 1 })))).toBe(0);
  });
});
