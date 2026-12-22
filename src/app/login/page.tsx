import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { count } from "drizzle-orm";
import { db, user } from "@/db";
import { getMe } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { Mark, Word } from "@/components/ui";
import { LoginForm } from "./form";
export const metadata: Metadata = { title: "Anmelden" };
export default async function Login({ searchParams }: { searchParams: Promise<{ weiter?: string }> }) {
  const [{ n }] = await db.select({ n: count() }).from(user); if (!n) redirect("/setup");
  const w = (await searchParams).weiter, next = w && /^\/[^/\\]/.test(w) ? w : "/"; if (await getMe()) redirect(next);
  return (
    <main className="min-h-dvh grid lg:grid-cols-[1fr_520px]">
      <div className="hidden lg:flex flex-col justify-between p-14"><div className="flex items-center gap-8 my-auto"><Mark size={150} /><div><Word size={118} /><div className="cond font-semibold mt-3" style={{ fontSize: 24, letterSpacing: ".115em" }}>RENTAL MANAGEMENT</div></div></div><p className="cond font-semibold" style={{ fontSize: 30 }}>From Standby to Live.</p></div>
      <div className="flex flex-col justify-center gap-7 p-6 sm:p-12 bg-panel"><div className="lg:hidden flex items-center gap-3"><Mark size={38} /><Word size={34} /></div><div><h1>Anmelden</h1><p className="text-muted mt-1">{(await getSettings()).company}</p></div><LoginForm next={next} /></div>
    </main>
  );
}
