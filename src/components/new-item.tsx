"use client";
import { useState, type ReactNode } from "react";
export function NewItemMode({ hasModels, existing, fresh, start }: { hasModels: boolean; existing: ReactNode; fresh: ReactNode; start: boolean }) {
  const [old, set] = useState(start && hasModels);
  return <>{hasModels ? <div className="seg" role="group" aria-label="Modell">{[[false, "Neues Modell"], [true, "Weiteres Exemplar"]].map(([v, t]) => <button key={String(v)} type="button" aria-pressed={old === v} onClick={() => set(v as boolean)}>{t}</button>)}</div> : null}{old ? existing : fresh}</>;
}
