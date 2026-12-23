import Link from "next/link";
import { useId, type ReactNode } from "react";
import { LIVE, MARK, TALLY, WORD } from "@/lib/brand";
import { catColor, STATUS_COLOR, type ItemState, type Status } from "@/lib/domain";

/** Bildmarke: das L von LNDNR mit Punkt. Der Punkt ist rot auf STANDBY und grün, wenn eine Produktion LIVE ist.
 * Auf farbigem Grund steht das L schwarz mit hellem Punkt, wie im Brand Sheet. */
export function Mark({ size = 32, live = false, ink = "currentColor", core }: { size?: number; live?: boolean; ink?: string; core?: string }) {
  return <svg width={size} height={size} viewBox="0 -1 161 161" role="img" aria-label={live ? "RNTL, LIVE" : "RNTL"} style={{ flex: "none" }}><path d={MARK.path} fill={ink} /><circle cx={MARK.dot[0]} cy={MARK.dot[1]} r={MARK.dot[2]} fill={core ?? (live ? LIVE : TALLY)} /></svg>;
}
/** Wortmarke mit Punkt. „size“ ist die Höhe der Buchstaben. */
export const Word = ({ size = 24, live = false, extra = "" }: { size?: number; live?: boolean; extra?: string }) => <span className="inline-flex items-baseline gap-3"><svg height={size} width={(size * WORD.w) / WORD.h} viewBox={`0 0 ${WORD.w} ${WORD.h}`} role="img" aria-label="RNTL" style={{ flex: "none" }}><path d={WORD.path} fill="currentColor" /><circle cx={WORD.dot[0]} cy={WORD.dot[1]} r={WORD.dot[2]} fill={live ? LIVE : TALLY} /></svg>{extra ? <span className="disp" style={{ fontSize: size, lineHeight: 1, fontWeight: 500 }}>{extra}</span> : null}</span>;
/** Kommandozeile aus der LNDNR-Gestaltung: eine kurze Meldung auf farbigem Balken. */
export const Cmd = ({ children, live = false, fs = 15, blink = true }: { children: ReactNode; live?: boolean; fs?: number; blink?: boolean }) => <span className="cmd" style={{ fontSize: fs, "--cmd": live ? LIVE : TALLY } as React.CSSProperties}><span aria-hidden className="text-muted">&gt;</span><mark>{children}</mark>{blink ? <i aria-hidden /> : null}</span>;
export function Led({ s, size = 11 }: { s: Status; size?: number }) {
  const c = STATUS_COLOR[s];
  return <span aria-hidden className={`led ${c ? "" : "led-off"}`} style={{ width: size, height: size, ...(c ? { background: c, boxShadow: `0 0 ${Math.round(size * 0.9)}px ${c}` } : {}) }} />;
}
export function Stat({ s, info, size = 11, fs = 15 }: { s: Status; info?: ReactNode; size?: number; fs?: number }) {
  return <span className="inline-flex items-center flex-wrap" style={{ gap: `2px ${Math.round(size * 0.8)}px` }}><span className="inline-flex items-center" style={{ gap: Math.round(size * 0.8) }}><Led s={s} size={size} /><b className="st" style={{ fontSize: fs }}>{s}</b></span>{info ? <span className="text-muted">{info}</span> : null}</span>;
}
export const ItemStat = ({ state, fs }: { state: ItemState; fs?: number }) => <Stat s={state.status} info={state.info} fs={fs} />;
export const Tape = ({ cat, children, fs }: { cat: string; children: ReactNode; fs?: number }) => <span className="tape" style={{ "--cat": catColor(cat), fontSize: fs } as React.CSSProperties}>{children}</span>;
export const Band = ({ cat, h = 34 }: { cat: string; h?: number }) => <span aria-hidden style={{ flex: "none", width: 6, height: h, background: catColor(cat) }} />;
export function Pic({ src, alt = "", h = 84, className = "" }: { src: string | null; alt?: string; h?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={alt} loading="lazy" className={`pic ${className}`} style={{ height: h }} /> : <span aria-hidden className={`pic flex items-center justify-center text-muted ${className}`} style={{ height: h }}><svg width={h * 0.42} height={h * 0.42} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8" /></svg></span>;
}
export function Head({ title, info, children }: { title: ReactNode; info?: ReactNode; children?: ReactNode }) {
  return <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"><div className="min-w-0"><h1>{title}</h1>{info ? <div className="text-muted mt-1">{info}</div> : null}</div>{children ? <div className="flex flex-wrap gap-2">{children}</div> : null}</header>;
}
export const Tabs = ({ items, label }: { items: { href: string; text: ReactNode; on: boolean }[]; label: string }) => <nav className="seg w-full overflow-x-auto" aria-label={label}>{items.map((i) => <Link key={i.href} href={i.href} scroll={false} aria-current={i.on ? "page" : undefined}>{i.text}</Link>)}</nav>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="card flex flex-col items-start gap-3 py-8"><h3>{title}</h3>{children ? <div className="text-muted max-w-prose flex flex-col items-start gap-3">{children}</div> : null}</div>;
export const X = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M5 5l14 14M19 5L5 19" /></svg>;
/** Beschriftung und Hinweis sind getrennt verknüpft, damit Vorleseprogramme den Hinweis nicht als Namen lesen. */
export function Field({ label, hint, className, children }: { label: string; hint?: ReactNode; className?: string; children: (a: { "aria-labelledby": string; "aria-describedby"?: string }) => ReactNode }) { const id = useId(); return <label className={`field ${className ?? ""}`}><span id={id}>{label}</span>{children({ "aria-labelledby": id, "aria-describedby": hint ? `${id}h` : undefined })}{hint ? <small id={`${id}h`}>{hint}</small> : null}</label>; }
export function In({ label, hint, className, ...p }: { label: string; hint?: ReactNode; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) { return <Field label={label} hint={hint} className={className}>{(a) => <input className="in" {...a} {...p} />}</Field>; }
export function Sel({ label, hint, className, options, ...p }: { label: string; hint?: ReactNode; className?: string; options: readonly (readonly [string, string])[] } & React.SelectHTMLAttributes<HTMLSelectElement>) { return <Field label={label} hint={hint} className={className}>{(a) => <select className="in" {...a} {...p}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}</Field>; }
export function Area({ label, hint, className, ...p }: { label: string; hint?: ReactNode; className?: string } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) { return <Field label={label} hint={hint} className={className}>{(a) => <textarea className="in" {...a} {...p} />}</Field>; }
export const Check = ({ label, hint, ...p }: { label: ReactNode; hint?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) => <label className="flex items-start gap-3 py-1"><input type="checkbox" {...p} /><span>{label}{hint ? <span className="block hint">{hint}</span> : null}</span></label>;
export const Bar = ({ pct, color = "var(--ink)", h = 10, label }: { pct: number; color?: string; h?: number; label?: string }) => <span role="img" aria-label={label ?? `${Math.round(pct)} Prozent`} className="block w-full overflow-hidden" style={{ height: h, background: "var(--ground)" }}><span className="block h-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} /></span>;
