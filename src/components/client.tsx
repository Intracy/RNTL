"use client";
import { useRouter } from "next/navigation";
import { startTransition, createContext, useActionState, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { Result } from "@/lib/action";

const Toast = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(Toast);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [m, set] = useState<{ t: string; n: number } | null>(null);
  const say = useCallback((t: string) => set((o) => ({ t, n: (o?.n ?? 0) + 1 })), []);
  useEffect(() => { if (!m) return; const t = setTimeout(() => set(null), 3200); return () => clearTimeout(t); }, [m]);
  return <Toast value={say}>{children}<div role="status" aria-live="polite">{m ? <div key={m.n} className="toast">{m.t}</div> : null}</div></Toast>;
}
type Action = (prev: Result | null, fd: FormData) => Promise<Result>;
/** Formular mit Rückmeldung: zeigt Fehler am Formular und Erfolg als kurze Einblendung. */
export function Form({ action, children, className = "", submit, submitClass = "btn btn-main", confirm, reset, buttons }: { action: Action; children?: ReactNode; className?: string; submit?: ReactNode; submitClass?: string; confirm?: string; reset?: boolean; buttons?: ReactNode }) {
  const say = useToast(), router = useRouter(), ref = useRef<HTMLFormElement>(null);
  const [state, run, busy] = useActionState(action, null);
  useEffect(() => { if (!state) return; if (state.ok && state.message) say(state.message); if (state.ok && reset) ref.current?.reset(); if (state.ok) { if (state.to) router.push(state.to); router.refresh(); } }, [state, say, router, reset]);
  return (
    <form ref={ref} action={run} className={className} onSubmit={(e) => {
      /* Selbst abschicken, denn React leert Formulare mit „action“ nach jeder Antwort, auch nach einem Fehler. */
      e.preventDefault(); if (confirm && !window.confirm(confirm)) return; const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(() => run(fd));
    }}>
      {children}
      {state && !state.ok ? <p role="alert" className="note" style={{ boxShadow: "inset 0 0 0 1.5px var(--red)" }}>{state.error}</p> : null}
      {submit || buttons ? <div className="flex flex-wrap gap-2 items-center">{submit ? <button className={submitClass} disabled={busy}>{busy ? "Moment …" : submit}</button> : null}{buttons}</div> : null}
    </form>
  );
}
/** Ein Knopf, der genau eine Aktion auslöst. */
export function Act({ action, data = {}, children, className = "btn", confirm, title }: { action: Action; data?: Record<string, string | number | boolean>; children: ReactNode; className?: string; confirm?: string; title?: string }) {
  const say = useToast(), router = useRouter(), [busy, start] = useTransition();
  return <button type="button" title={title} aria-label={title} className={className} disabled={busy} onClick={() => { if (confirm && !window.confirm(confirm)) return; const fd = new FormData(); for (const [k, v] of Object.entries(data)) fd.set(k, String(v)); start(async () => { const r = await action(null, fd); say(r.ok ? r.message ?? "Gespeichert." : r.error); if (r.ok && r.to) router.push(r.to); else router.refresh(); }); }}>{children}</button>;
}
export function Copy({ text, children, className = "btn" }: { text: string; children: ReactNode; className?: string }) {
  const say = useToast();
  return <button type="button" className={className} onClick={() => navigator.clipboard.writeText(text).then(() => say("Kopiert."), () => window.prompt("Zum Kopieren markieren:", text))}>{children}</button>;
}
export function ThemeSwitch({ value }: { value: string }) {
  const [t, set] = useState(value);
  return <div className="seg" role="group" aria-label="Darstellung">{[["dunkel", "Dunkel"], ["hell", "Hell"], ["auto", "Wie das Gerät"]].map(([k, n]) => <button key={k} type="button" aria-pressed={t === k} onClick={() => { set(k); document.cookie = `thema=${k};path=/;max-age=31536000;samesite=lax`; document.documentElement.dataset.theme = k === "auto" ? (matchMedia("(prefers-color-scheme: light)").matches ? "hell" : "dunkel") : k; }}>{n}</button>)}</div>;
}
/** Unterschriftenfeld. Schreibt das Bild als data-Adresse in ein verstecktes Feld. */
export function SignaturePad({ name = "signature" }: { name?: string }) {
  const c = useRef<HTMLCanvasElement>(null), [v, set] = useState(""), down = useRef(false);
  const pos = (e: React.PointerEvent) => { const r = c.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 640, ((e.clientY - r.top) / r.height) * 220] as const; };
  return (
    <div className="flex flex-col gap-2">
      <canvas ref={c} width={640} height={220} aria-label="Unterschrift" className="w-full rounded-xl touch-none" style={{ background: "#fff", aspectRatio: "640/220" }}
        onPointerDown={(e) => { down.current = true; c.current!.setPointerCapture(e.pointerId); const x = c.current!.getContext("2d")!; x.lineWidth = 4; x.lineCap = "round"; x.lineJoin = "round"; x.strokeStyle = "#0e0e10"; x.beginPath(); x.moveTo(...pos(e)); }}
        onPointerMove={(e) => { if (!down.current) return; const x = c.current!.getContext("2d")!; x.lineTo(...pos(e)); x.stroke(); }}
        onPointerUp={() => { down.current = false; set(c.current!.toDataURL("image/png")); }} />
      <input type="hidden" name={name} value={v} />
      <button type="button" className="link self-start" onClick={() => { c.current!.getContext("2d")!.clearRect(0, 0, 640, 220); set(""); }}>Unterschrift löschen</button>
    </div>
  );
}
/** Filterfelder, die beim Tippen die Adresse ändern. */
export function LiveSearch({ name = "q", value = "", placeholder }: { name?: string; value?: string; placeholder: string }) {
  const router = useRouter(), t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return <input className="in" type="search" defaultValue={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => { const v = e.target.value; clearTimeout(t.current); t.current = setTimeout(() => { const u = new URL(location.href); if (v) u.searchParams.set(name, v); else u.searchParams.delete(name); router.replace(u.pathname + u.search, { scroll: false }); }, 220); }} />;
}
export const Print = ({ children }: { children: ReactNode }) => <button type="button" className="btn" onClick={() => print()}>{children}</button>;
export function AutoRefresh({ seconds }: { seconds: number }) { const r = useRouter(); useEffect(() => { const t = setInterval(() => r.refresh(), seconds * 1000); return () => clearInterval(t); }, [r, seconds]); return null; }
/** Hält die Anmeldung zum Offline-Scannen bereit. */
export function RegisterSW() { useEffect(() => { if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []); return null; }
