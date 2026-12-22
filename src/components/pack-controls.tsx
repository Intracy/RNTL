"use client";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { changeLine } from "@/actions/projects";
import { useToast } from "./client";
export function PackControls({ projectId, modelId, qty, name, disabled, small, set }: { projectId: string; modelId: string; qty: number; name: string; disabled?: boolean; small?: boolean; set?: boolean }) {
  const [busy, start] = useTransition(), [n, setN] = useOptimistic(qty), say = useToast(), router = useRouter();
  const go = (d: number) => start(async () => { setN(Math.max(0, n + d)); const fd = new FormData(); fd.set("projectId", projectId); fd.set("modelId", modelId); fd.set("qty", String(d)); fd.set("add", "true"); const r = await changeLine(null, fd); if (!r.ok) say(r.error); else if (r.message !== "Packliste geändert.") say(r.message ?? ""); router.refresh(); });
  if (small) return <button type="button" className="w-8 h-8 rounded-lg flex-none hover:bg-ground font-bold" aria-label={`${name} weniger`} disabled={busy} onClick={() => go(-1)}>−</button>;
  return n > 0 && !set ? <div className="flex items-center justify-between"><button type="button" className="w-10 h-10 rounded-lg bg-ground font-bold text-lg" aria-label={`${name} weniger`} onClick={() => go(-1)}>−</button><b className="text-[17px]" aria-live="polite">{n}</b><button type="button" className="w-10 h-10 rounded-lg bg-ground font-bold text-lg" aria-label={`${name} mehr`} onClick={() => go(1)}>+</button></div> : <button type="button" className="btn btn-sm w-full" style={{ background: "var(--over)", borderColor: "transparent" }} disabled={busy || disabled} onClick={() => go(1)}>{disabled ? "Nicht frei" : "Hinzufügen"}</button>;
}
