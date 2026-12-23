import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { count } from "drizzle-orm";
import { setupAdmin } from "@/actions/users";
import { Form } from "@/components/client";
import { Cmd, In, Word } from "@/components/ui";
import { db, user } from "@/db";
export const metadata: Metadata = { title: "Einrichtung" }; export const dynamic = "force-dynamic";
export default async function Setup() {
  const [{ n }] = await db.select({ n: count() }).from(user); if (n) redirect("/login");
  return (
    <main className="min-h-dvh flex flex-col items-center justify-center gap-8 p-5 py-12"><div className="w-full max-w-xl flex flex-wrap items-end justify-between gap-4"><Word size={44} /><Cmd>Ton ab. Kamera ab.</Cmd></div>
      <section className="over w-full max-w-xl flex flex-col gap-5"><div><h1>Willkommen in der Regie</h1><p className="text-muted mt-2">Hier entsteht der erste Admin. Er darf alles und legt danach weitere Benutzer mit ihren Rollen an.</p></div>
        <Form action={setupAdmin} submit="RNTL einrichten" className="flex flex-col gap-4"><In label="Einrichtungscode" name="code" required autoComplete="off" hint={<>Steht beim ersten Start im Protokoll: <code>docker compose logs rntl</code></>} /><In label="Firma" name="company" required /><In label="Dein Name" name="name" required autoComplete="name" /><In label="E-Mail-Adresse" name="email" type="email" required autoComplete="username" /><div className="grid sm:grid-cols-2 gap-4"><In label="Passwort" name="password" type="password" minLength={10} required autoComplete="new-password" hint="Mindestens 10 Zeichen" /><In label="Passwort wiederholen" name="password2" type="password" minLength={10} required autoComplete="new-password" /></div></Form></section></main>
  );
}
