import Link from "next/link";
import { useId, type ReactNode } from "react";
import { catColor, STATUS_COLOR, type ItemState, type Status } from "@/lib/domain";

/** Bildzeichen: offener Ring wartet, geschlossener Ring mit grünem Kern ist im Einsatz. */
export function Mark({ size = 32, live = false, ink = "currentColor", core }: { size?: number; live?: boolean; ink?: string; core?: string }) {
  return live ? (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="standby, LIVE"><rect x="8.5" y="8.5" width="47" height="47" rx="11" fill="none" stroke={ink} strokeWidth="9" /><rect x="22" y="22" width="20" height="20" rx="4" fill={core ?? "#30d158"} /></svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="standby"><path d="M42 8.5H44.5A11 11 0 0 1 55.5 19.5V44.5A11 11 0 0 1 44.5 55.5H19.5A11 11 0 0 1 8.5 44.5V19.5A11 11 0 0 1 19.5 8.5H22" fill="none" stroke={ink} strokeWidth="9" /><rect x="27.5" y="4" width="9" height="30" fill={core ?? "#f5362b"} /></svg>
  );
}
export const Word = ({ size = 26, extra = "" }: { size?: number; extra?: string }) => <span className="cond" style={{ fontSize: size, fontWeight: 600, lineHeight: 1, letterSpacing: "-.012em" }}>standby.{extra}</span>;
export function Led({ s, size = 11 }: { s: Status; size?: number }) {
  const c = STATUS_COLOR[s];
  return <span aria-hidden className={`led ${c ? "" : "led-off"}`} style={{ width: size, height: size, ...(c ? { background: c, boxShadow: `0 0 ${Math.round(size * 0.9)}px ${c}` } : {}) }} />;
}
export function Stat({ s, info, size = 11, fs = 15 }: { s: Status; info?: ReactNode; size?: number; fs?: number }) {
  return <span className="inline-flex items-center flex-wrap" style={{ gap: `2px ${Math.round(size * 0.8)}px` }}><span className="inline-flex items-center" style={{ gap: Math.round(size * 0.8) }}><Led s={s} size={size} /><b className="st" style={{ fontSize: fs }}>{s}</b></span>{info ? <span className="text-muted">{info}</span> : null}</span>;
}
export const ItemStat = ({ state, fs }: { state: ItemState; fs?: number }) => <Stat s={state.status} info={state.info} fs={fs} />;
export const Tape = ({ cat, children, fs }: { cat: string; children: ReactNode; fs?: number }) => <span className="tape" style={{ background: catColor(cat), fontSize: fs }}>{children}</span>;
export const Band = ({ cat, h = 34 }: { cat: string; h?: number }) => <span aria-hidden style={{ flex: "none", width: 14, height: h, background: catColor(cat) }} />;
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
export const Bar = ({ pct, color = "var(--ink)", h = 10, label }: { pct: number; color?: string; h?: number; label?: string }) => <span role="img" aria-label={label ?? `${Math.round(pct)} Prozent`} className="block w-full overflow-hidden" style={{ height: h, background: "var(--ground)", borderRadius: 3 }}><span className="block h-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color, borderRadius: 3 }} /></span>;
