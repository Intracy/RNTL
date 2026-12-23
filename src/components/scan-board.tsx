"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveHandover } from "@/actions/projects";
import { reportDamage } from "@/actions/care";
import type { ScanMode, ScanResult } from "@/lib/availability";
import { normNumber, parseScan, type ReservationState, type Status } from "@/lib/domain";
import { applyScan, GOAL, RANK, replayScans, scanBatches, type Job, type Progress } from "@/lib/scan-queue";
import { plural } from "@/lib/format";
import { Camera } from "./camera";
import { Form, SignaturePad, useToast } from "./client";
import { Bar, Check, In, Led, Mark, Pic, Tape } from "./ui";

export type ScanRow = { id: string; lineId: string; itemId: string; number: string; code: string; serial: string | null; rfid: string | null; caseId: string | null; name: string; category: string; image: string | null; qty: number; returned: number; state: ReservationState; place: string; blocked: string | null; bulk: boolean };
const uuid = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

export function ScanBoard({ project, rows, mode, sound: soundOn, moments, canCare }: { project: { id: string; missing: number; live: boolean; name: string; when: string }; rows: ScanRow[]; mode: ScanMode; sound: boolean; moments: boolean; canCare: boolean }) {
  const [confirmed, setConfirmed] = useState(project.live);
  const [state, setState] = useState<Progress>({}), [queue, setQueue] = useState<Job[]>([]), [net, setNet] = useState(true), [last, setLast] = useState<string | null>(null), [cam, setCam] = useState(false), [count, setCount] = useState<number | null>(null), [cheer, setCheer] = useState(false), [ask, setAsk] = useState<ScanRow | null>(null), [damage, setDamage] = useState(false), [sound, setSound] = useState(soundOn);
  const say = useToast(), router = useRouter(), input = useRef<HTMLInputElement>(null), key = `rntl-scan-${project.id}`, flushing = useRef(false), audio = useRef<AudioContext | null>(null);
  const list = useMemo(() => rows.map((r) => { const o = state[r.id]; return o && RANK[o.state] >= RANK[r.state] ? { ...r, ...o } : r; }), [rows, state]);
  const isDone = useCallback((r: ScanRow) => (mode === "rueckgabe" ? r.state === "zurueck" : RANK[r.state] >= RANK[GOAL[mode]]), [mode]);
  const shown = mode === "rueckgabe" ? list.filter((r) => RANK[r.state] >= 2) : list, missing = mode === "rueckgabe" ? 0 : project.missing, total = missing + shown.reduce((n, r) => n + r.qty, 0), done = shown.reduce((n, r) => n + (isDone(r) ? r.qty : mode === "rueckgabe" ? r.returned : 0), 0), complete = total > 0 && done === total && (mode !== "ausgabe" || confirmed), next = shown.find((r) => !isDone(r) && !r.blocked);
  const beep = (f: number, ms = 90) => { if (!sound) return; try { const a = (audio.current ??= new AudioContext()), o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.08, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + ms / 1000); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + ms / 1000); } catch { /* ohne Ton weiter */ } };

  const store = useCallback((q: Job[]) => { setQueue(q); try { if (q.length) localStorage.setItem(key, JSON.stringify(q)); else localStorage.removeItem(key); } catch { /* Speicher gesperrt */ } }, [key]);
  const read = useCallback((): Job[] => { try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; } }, [key]);
  useEffect(() => {
    setConfirmed(project.live);
    const pending = read();
    if (pending.length) setState(replayScans(rows, pending));
  }, [project.live, rows, read]);
  const send = useCallback(async (jobs: Job[]) => { const r = await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: project.id, scans: jobs }) }); if (r.status === 401 || r.status === 403 || r.status === 400) { const e = (await r.json()) as { fehler: string }; return { error: e.fehler }; } if (!r.ok) throw new Error("server"); return (await r.json()) as { ergebnisse: (ScanResult & { eventId: string })[] }; }, [project.id]);
  const flush = useCallback(async () => {
    if (flushing.current) return; const jobs = read(); if (!jobs.length) return; flushing.current = true;
    const bad: string[] = [];
    let processed = 0;
    try {
      for (const batch of scanBatches(jobs)) {
        const r = await send(batch);
        if ("error" in r) return say(r.error!);
        const sent = new Set(r.ergebnisse.map((e) => e.eventId));
        store(read().filter((j) => !sent.has(j.eventId)));
        processed += sent.size;
        for (const e of r.ergebnisse) if (!e.ok) bad.push(e.number ?? e.message);
        setNet(true);
      }
      if (!bad.length) say(`${plural(processed, "Scan", "Scans")} abgeglichen.`);
    } catch { setNet(false); }
    finally {
      flushing.current = false;
      if (bad.length) say(`${plural(bad.length, "Scan passte", "Scans passten")} nicht: ${bad.join(", ")}`);
      if (processed && !read().length) { setState({}); router.refresh(); }
    }
  }, [read, send, store, say, router]);
  useEffect(() => { const q = read(); setQueue(q); setNet(navigator.onLine); if (q.length) void flush(); const on = () => { setNet(true); void flush(); }, off = () => setNet(false); addEventListener("online", on); addEventListener("offline", off); const t = setInterval(() => { if (navigator.onLine && read().length) void flush(); }, 20000); return () => { removeEventListener("online", on); removeEventListener("offline", off); clearInterval(t); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Der Go-Live-Moment: kurzer Countdown nach dem letzten Teil, rein visuell und ohne Wartezeit für die Buchung.
  const was = useRef(complete);
  useEffect(() => { if (!complete) { setCount(null); setCheer(false); } else if (!was.current && mode === "ausgabe") { if (moments) setCount(3); else setCheer(true); } else if (complete && !was.current) say(mode === "packen" ? "All systems ready." : "That’s a wrap!"); was.current = complete; }, [complete, mode, moments, say]);
  useEffect(() => { if (count == null) return; beep(count ? 440 : 880, count ? 90 : 320); const t = setTimeout(() => { if (count > 1) setCount(count - 1); else { setCount(null); setCheer(true); beep(880, 320); } }, 380); return () => clearTimeout(t); }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

  async function book(raw: string, returned?: number) {
    const k = parseScan(raw), n = normNumber(k); if (!k) return; const self = list.filter((r) => r.code === k || normNumber(r.number) === n || r.serial?.toUpperCase() === k || r.rfid === k), hits = [...self, ...list.filter((r) => self.some((s) => s.itemId === r.caseId))];
    const one = self[0], blocked = hits.find((r) => r.blocked);
    if (blocked && mode !== "rueckgabe") { beep(180, 200); return say(`${blocked.number} ist gesperrt. ${blocked.blocked}`); }
    if (mode === "rueckgabe" && one?.bulk && returned == null && one.qty > 1 && one.state === "draussen") { setAsk(one); return; }
    if (self.length && hits.every(isDone)) return say(`${one.number} ist schon gebucht.`); setAsk(null);
    const job: Job = { eventId: uuid(), code: k, mode, at: new Date().toISOString(), returned, returnedTotal: returned == null ? undefined : one.returned + returned }, before = state;
    if (hits.length) {
      setState((s) => { const next = { ...s }; applyScan(next, hits, job); return next; });
      setLast(hits[0].id); beep(660);
      if (read().length) { store([...read(), { ...job, code: one.code }]); void flush(); return; }
    }
    try {
      const r = await send([job]); setNet(true); if ("error" in r) { setState(before); setLast(null); return say(r.error!); } const e = r.ergebnisse[0];
      if (!e.ok) { setState(before); setLast(null); beep(180, 200); return say(e.message); } if (e.project === "live") setConfirmed(true);
      if (!hits.length || e.swapped || !e.project || (mode === "ausgabe" && done + hits.reduce((n, h) => n + (isDone(h) ? 0 : h.qty), 0) >= total && e.project !== "live")) { say(e.swapped ? `${e.number} ersetzt ${e.swapped}.` : e.message); setState({}); router.refresh(); } if (read().length) void flush();
    } catch { setNet(false); if (!hits.length) return say("Ohne Netz geht nur, was auf der Liste steht."); store([...read(), { ...job, code: one.code }]); }
  }
  const submit = (e: React.FormEvent) => { e.preventDefault(); const v = input.current!.value; input.current!.value = ""; void book(v); };
  const led = (r: ScanRow): Status => (r.blocked && mode !== "rueckgabe" ? "SERVICE" : mode === "ausgabe" ? (isDone(r) ? "LIVE" : "STANDBY") : mode === "packen" ? (r.state === "draussen" ? "LIVE" : isDone(r) ? "READY" : "ON CUE") : r.state === "zurueck" ? "WRAP" : "LIVE");
  const live = mode === "ausgabe" && complete && count == null, title = count != null ? String(count) : mode === "ausgabe" ? (live ? "LIVE" : "STANDBY") : mode === "packen" ? (complete ? "READY" : "ON CUE") : complete ? "WRAP" : "LIVE", rest = total - done;
  const hint = missing ? `${plural(missing, "Teil fehlt", "Teile fehlen")} in der Reservierung. Prüfe die Packliste.` : mode === "ausgabe" && total > 0 && done === total && !confirmed ? "Alle erfassten Teile gescannt. LIVE erst nach Bestätigung durch den Server." : count != null ? "Alles gescannt. Gleich geht es los." : !shown.length ? (mode === "rueckgabe" ? "Von dieser Produktion ist nichts draußen." : "Die Packliste ist noch leer.") : live ? `Alle ${total} Teile sind draußen. Gute Show!` : complete ? (mode === "packen" ? "Alles gepackt und abholbereit." : "Alles zurück. Die Prüfung wartet unter Care.") : done === 0 ? "Scanne das erste Gerät." : `Noch ${plural(rest, "Teil", "Teile")} bis ${mode === "ausgabe" ? "LIVE" : mode === "packen" ? "READY" : "WRAP"}`;
  return (
    <div className="split" style={{ "--w": "430px" } as React.CSSProperties}>
      <div className="flex flex-col gap-2 min-w-0 max-lg:order-2">{shown.map((r) => { const s = led(r), d = isDone(r); return (
        <button key={r.id} type="button" onClick={() => void book(r.code)} disabled={d} aria-label={`${r.number} ${r.name}, ${s}`} className={`flex items-center gap-4 w-full text-left rounded-xl px-3 py-2.5 disabled:!opacity-100 ${r.id === last ? "go-flash" : ""}`} style={{ background: r.id === last ? "var(--over)" : "var(--panel)" }}>
          <span className="w-[72px] flex-none hidden sm:block"><Pic src={r.image} h={52} /></span><span className="flex-1 min-w-0"><Tape cat={r.category}>{r.number}</Tape><b className="block font-semibold text-[17px] leading-tight mt-1">{r.qty > 1 ? `${r.qty} × ` : ""}{r.name}</b><span className="text-muted text-[14px]">{r.blocked && mode !== "rueckgabe" ? r.blocked : mode === "rueckgabe" && r.returned && !d ? `${r.returned} von ${r.qty} zurück` : d ? "" : r.place}</span></span><b className="st text-[18px]">{s}</b><Led s={s} size={22} /></button>); })}</div>
      <aside className="over flex flex-col gap-5 max-lg:order-1" style={live || cheer ? { background: "#30d158", color: "#0e0e10", "--muted": "#0e0e10", "--ink": "#0e0e10", "--line": "#0e0e10" } as React.CSSProperties : {}}>
        <div className="flex justify-between gap-3"><div><h2><Link href={`/projekte/${project.id}`} className="no-underline">{project.name}</Link></h2><p>{project.when}</p></div><button type="button" className="btn btn-sm" aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? "Ton an" : "Ton aus"}</button></div>
        <div className="flex flex-col items-center text-center gap-3 py-2"><span className="max-sm:hidden"><Mark size={118} live={live} core={live ? "#0e0e10" : mode === "packen" ? (complete ? "#ffd02e" : "#3d9bff") : mode === "rueckgabe" ? (complete ? "#b56bff" : "#30d158") : undefined} /></span><b className="disp" style={{ fontSize: "clamp(56px, 7vw, 88px)", lineHeight: 0.95, fontWeight: 700, letterSpacing: "-.045em" }} aria-live="assertive">{title}</b><p className="text-[17px] font-medium" aria-live="polite">{hint}</p></div>
        <div><div className="flex justify-between items-baseline mb-2"><span>{mode === "packen" ? "Gepackt" : mode === "ausgabe" ? "Ausgegeben" : "Zurück"}</span><b className="disp font-semibold" style={{ fontSize: 34, lineHeight: 1 }}>{done} von {total}</b></div>{live ? null : <Bar pct={total ? (done / total) * 100 : 0} color={mode === "packen" ? "#ffd02e" : mode === "ausgabe" ? "#30d158" : "#b56bff"} h={12} />}</div>
        {!net || queue.length ? <div className="note" style={{ background: "var(--ink)", color: "var(--ground)" }} role="status"><b className="font-semibold block">{net ? "Wird abgeglichen" : "Kein Netz, mach einfach weiter"}</b>{queue.length ? `${plural(queue.length, "Scan ist", "Scans sind")} auf diesem Gerät gespeichert.` : "Deine Scans werden hier gespeichert."}</div> : null}
        {ask ? <form className="inset flex flex-col gap-3" style={{ color: "#f4f2ee", background: "#0e0e10" }} onSubmit={(e) => { e.preventDefault(); void book(ask.code, Number(new FormData(e.currentTarget).get("n"))); }}><label className="field">Wie viele {ask.name} sind zurück?<input className="in" style={{ color: "#f4f2ee", background: "#1d1d21" }} name="n" type="number" min={1} max={ask.qty - ask.returned} defaultValue={ask.qty - ask.returned} autoFocus /></label><div className="flex gap-2"><button className="btn btn-strong" style={{ color: "#f4f2ee" }}>Buchen</button><button type="button" className="btn" style={{ color: "#f4f2ee" }} onClick={() => setAsk(null)}>Abbrechen</button></div></form> : null}
        {!complete && shown.length ? <>{cam ? <Camera onCode={(c) => void book(c)} /> : null}<form onSubmit={submit} className="flex gap-2"><input ref={input} className="in" placeholder="Nummer oder Code" aria-label="Nummer oder Code" autoComplete="off" /><button className="btn btn-strong">Buchen</button></form><button type="button" className="btn btn-main" onClick={() => setCam((c) => !c)}>{cam ? "Kamera aus" : "Mit Kamera scannen"}</button>{next ? <p className="text-center text-muted">Als Nächstes: {next.name}{next.place ? `, ${next.place}` : ""}</p> : null}</> : null}
        {mode === "packen" && complete ? <Link className="btn btn-live" href={`/scan/${project.id}?modus=ausgabe`}>Weiter zur Ausgabe</Link> : null}{mode === "rueckgabe" && complete && canCare ? <Link className="btn btn-main" href="/care">Zur Prüfung</Link> : null}
        {mode !== "packen" && done > 0 ? <details><summary className="link">{mode === "ausgabe" ? "Übergabe unterschreiben lassen" : "Rückgabe unterschreiben lassen"}</summary><Form action={saveHandover} submit="Protokoll speichern" className="flex flex-col gap-3 mt-3"><input type="hidden" name="projectId" value={project.id} /><input type="hidden" name="direction" value={mode} /><In label="Name" name="name" required /><In label="Bemerkung" name="note" /><SignaturePad /></Form></details> : null}
        {mode === "rueckgabe" ? <details open={damage} onToggle={(e) => setDamage(e.currentTarget.open)}><summary className="link">Schaden melden</summary><Form action={reportDamage} submit="Schaden speichern" className="flex flex-col gap-3 mt-3" reset><label className="field">Gerät<select className="in" name="code">{shown.map((r) => <option key={r.id} value={r.number}>{r.number}, {r.name}</option>)}</select></label><In label="Was ist kaputt?" name="title" placeholder="Reflektor verbogen" required /><In label="Fotos" name="photo" type="file" accept="image/*" capture="environment" multiple /><Check label="Bis zur Reparatur sperren" name="blocks" defaultChecked /><Check label="Dem Kunden berechnen" name="chargeCustomer" /></Form></details> : null}
      </aside>
    </div>
  );
}
