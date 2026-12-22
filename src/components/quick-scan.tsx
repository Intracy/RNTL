"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import type { Result } from "@/lib/action";
import { Camera } from "./camera";
import { useToast } from "./client";
/** Eingabefeld mit Kamera: für Handscanner, Tastatur und Handy. */
export function QuickScan({ action, data, autoCam = false }: { action: (p: Result | null, fd: FormData) => Promise<Result>; data: Record<string, string>; autoCam?: boolean }) {
  const [cam, setCam] = useState(autoCam), [busy, start] = useTransition(), say = useToast(), router = useRouter(), ref = useRef<HTMLInputElement>(null);
  const go = (code: string) => code.trim() && start(async () => { const fd = new FormData(); for (const [k, v] of Object.entries(data)) fd.set(k, v); fd.set("code", code); const r = await action(null, fd); say(r.ok ? r.message ?? "Erfasst." : r.error); if (ref.current) { ref.current.value = ""; ref.current.focus(); } if (r.ok && r.to) router.push(r.to); else router.refresh(); });
  return <div className="flex flex-col gap-3">{cam ? <Camera onCode={go} paused={busy} /> : null}<form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(ref.current!.value); }}><input ref={ref} className="in" placeholder="Nummer oder Code" aria-label="Nummer oder Code" autoFocus={!autoCam} autoComplete="off" /><button className="btn btn-strong" disabled={busy}>Buchen</button></form><button type="button" className="btn" onClick={() => setCam((c) => !c)}>{cam ? "Kamera aus" : "Mit Kamera scannen"}</button></div>;
}
