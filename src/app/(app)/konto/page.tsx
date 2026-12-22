import { cookies } from "next/headers";
import { changeOwnPassword, signOut } from "@/actions/users";
import { Act, Form, ThemeSwitch } from "@/components/client";
import { TwoFactor } from "@/components/two-factor";
import { Head, In } from "@/components/ui";
import { isRole, ROLES } from "@/lib/rights";
import { getMe } from "@/lib/session";
import { redirect } from "next/navigation";
export const metadata = { title: "Konto" };
export default async function Konto({ searchParams }: { searchParams: Promise<{ hinweis?: string }> }) { const me = await getMe(); if (!me) redirect("/login"); const h = (await searchParams).hinweis, first = me.mustChangePassword;
  return <div className="max-w-4xl flex flex-col gap-5"><Head title={me.name} info={`${me.email}, ${isRole(me.role) ? ROLES[me.role].label : me.role}`}><Act action={signOut}>Abmelden</Act></Head>{first ? <p className="note font-semibold">Willkommen bei Standby. Setze zuerst dein eigenes Passwort.</p> : h === "2fa" ? <p className="note font-semibold">In diesem Team ist die Zwei-Faktor-Anmeldung Pflicht. Richte sie kurz ein, dann geht es weiter.</p> : null}
    <div className="grid md:grid-cols-2 gap-5 items-start"><section className="over"><h2>{first ? "Eigenes Passwort setzen" : "Passwort ändern"}</h2><Form action={changeOwnPassword} submit="Passwort speichern" className="flex flex-col gap-4 mt-4" reset><In label={first ? "Startpasswort" : "Bisheriges Passwort"} name="current" type="password" autoComplete="current-password" required /><In label="Neues Passwort" name="password" type="password" autoComplete="new-password" minLength={10} required hint="Mindestens 10 Zeichen" /><In label="Neues Passwort wiederholen" name="password2" type="password" autoComplete="new-password" minLength={10} required /></Form></section>
      {first ? null : <div className="flex flex-col gap-5"><section className="card"><h2>Zwei-Faktor-Anmeldung</h2><TwoFactor on={!!me.twoFactorEnabled} /></section><section className="card flex flex-col gap-3"><h2>Darstellung</h2><ThemeSwitch value={(await cookies()).get("thema")?.value ?? "dunkel"} /></section></div>}</div></div>; }
