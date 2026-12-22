"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Mark } from "./ui";

const I: Record<string, string> = {
  Control: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", Live: "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7.5 16.5a6.4 6.4 0 0 1 0-9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 19.5a10.6 10.6 0 0 1 0-15M19.5 4.5a10.6 10.6 0 0 1 0 15",
  Inventar: "M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8", Projekte: "M5 4h14v17H5zM9 9l1.5 1.5L13 8M9 15l1.5 1.5L13 14M15 10h1M15 16h1", Scan: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10",
  Care: "M14 7a4 4 0 0 1 5-4l-2 3 2 2 3-2a4 4 0 0 1-5 5l-8 8a2.1 2.1 0 0 1-3-3z", Connect: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5M17 4a3.5 3.5 0 0 1 0 7M18.5 15c2.2.8 3.5 2.800 3.5 6",
  Insights: "M4 20V4M4 20h16M8.5 16v-4M13 16V7M17.5 16v-6", Crew: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5", Setup: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4.500v5M10 14.500v5", Konto: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M6 18.500c1-2.500 3.200-3.500 6-3.500s5 1 6 3.500",
};
export function Dock({ links, live }: { links: { name: string; href: string; badge?: number }[]; live: boolean }) {
  const path = usePathname(), [open, setOpen] = useState(false);
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  /* Auf dem Handy passen vier Bereiche und „Mehr“, am Rechner stehen alle in der Leiste. */
  const main = ["Control", "Scan", "Inventar", "Projekte"].filter((n) => links.some((l) => l.name === n)), few = links.length <= 5, rest = links.filter((l) => !main.includes(l.name)), waiting = rest.reduce((n, l) => n + (l.badge ?? 0), 0);
  return (
    <nav className="dock" aria-label="Bereiche">
      <Link href="/" className="mark" aria-label="Startseite" style={{ padding: "2px 0 10px", color: "var(--ink)" }}><Mark size={34} live={live} /></Link>
      {links.map((l) => { const on = active(l.href); return (
        <Link key={l.name} href={l.href} onClick={() => setOpen(false)} className={few || main.includes(l.name) || open ? (main.includes(l.name) || few ? "" : "extra") : "max-md:!hidden"} aria-current={on ? "page" : undefined}><span className="relative"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={I[l.name]} /></svg>{l.badge ? <span className="absolute -top-2 -right-3 min-w-[19px] h-[19px] px-1 rounded-full flex items-center justify-center text-[12px] font-bold" style={{ background: "var(--ink)", color: "var(--ground)" }}>{l.badge}</span> : null}</span>{l.name}</Link>); })}
      {few ? null : <button type="button" className="md:!hidden" aria-expanded={open} aria-current={!open && rest.some((l) => active(l.href)) ? "page" : undefined} onClick={() => setOpen(!open)}><span className="relative"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>{waiting && !open ? <span className="absolute -top-1 -right-2 w-3 h-3 rounded-full" style={{ background: "var(--ink)" }}><span className="sr-only">{waiting} offen</span></span> : null}</span>{open ? "Weniger" : "Mehr"}</button>}
    </nav>
  );
}
