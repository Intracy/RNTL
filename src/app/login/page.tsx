import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { count } from "drizzle-orm";
import { db, user } from "@/db";
import { getMe } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { Cmd, Word } from "@/components/ui";
import { LoginForm } from "./form";
export const metadata: Metadata = { title: "Anmelden" };
export default async function Login({ searchParams }: { searchParams: Promise<{ weiter?: string }> }) {
  const [{ n }] = await db.select({ n: count() }).from(user); if (!n) redirect("/setup");
  const w = (await searchParams).weiter, next = w && /^\/[^/\\]/.test(w) ? w : "/"; if (await getMe()) redirect(next);
  return (
    <main className="min-h-dvh grid lg:grid-cols-[1fr_520px]">
      <div className="hidden lg:flex flex-col justify-between p-14"><span className="disp font-medium" style={{ fontSize: 26 }}>Rental Management</span><span className="w-full max-w-[860px]"><Word size={150} /></span><Cmd fs={24}>Alles auf Standby.</Cmd></div>
      <div className="flex flex-col justify-center gap-7 p-6 sm:p-12 bg-panel"><div className="lg:hidden"><Word size={34} /></div><div><h1>Anmelden</h1><p className="text-muted mt-1">{(await getSettings()).company}</p></div><LoginForm next={next} /></div>
    </main>
  );
}
