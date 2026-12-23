import type { Metadata } from "next";
import type { ReactNode } from "react";
import { and, count, eq, isNull, ne } from "drizzle-orm";
import { RegisterSW } from "@/components/client";
import { Dock } from "@/components/dock";
import { db, foundMessages, items, projects, repairs } from "@/db";
import { can, getMe } from "@/lib/session";

const isLive = async () => (await db.select({ n: count() }).from(projects).where(and(eq(projects.status, "live"), ne(projects.source, "leihgabe"))))[0].n > 0;
export async function generateMetadata(): Promise<Metadata> { return (await getMe()) && (await isLive()) ? { icons: { icon: "/icon-live.svg?v=2" } } : {}; }
export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await getMe(); if (!me) return <>{children}</>;
  const [live, [req], [wrap], [found], [rep]] = await Promise.all([isLive(), db.select({ n: count() }).from(projects).where(and(eq(projects.status, "anfrage"), eq(projects.source, "shop"))), db.select({ n: count() }).from(items).where(and(eq(items.base, "wrap"), isNull(items.archivedAt))), db.select({ n: count() }).from(foundMessages).where(isNull(foundMessages.readAt)), db.select({ n: count() }).from(repairs).where(eq(repairs.state, "gemeldet"))]);
  const all = [
    { name: "Control", href: "/", ok: can(me, "projekte.sehen") }, { name: "Live", href: "/live", ok: can(me, "projekte.sehen") }, { name: "Scan", href: "/scan", ok: can(me, "scan") }, { name: "Inventar", href: "/inventar", ok: can(me, "inventar.sehen") }, { name: "Projekte", href: "/projekte", ok: can(me, "scan") },
    { name: "Care", href: "/care", ok: can(me, "care"), badge: wrap.n + found.n + rep.n }, { name: "Connect", href: "/connect", ok: can(me, "kontakte"), badge: req.n }, { name: "Insights", href: "/insights", ok: can(me, "insights") }, { name: "Crew", href: "/crew", ok: can(me, "scan") },
    { name: "Setup", href: "/einstellungen", ok: can(me, "einstellungen") || can(me, "benutzer") }, { name: "Konto", href: "/konto", ok: true },
  ];
  return <div className="app"><RegisterSW />{me.mustChangePassword ? null : <Dock links={all.filter((l) => l.ok).map(({ ok: _o, ...l }) => l)} live={live} />}<main className="work">{children}</main></div>;
}
