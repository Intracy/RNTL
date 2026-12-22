"use server";
import { headers } from "next/headers";
import { and, count, eq, ne, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { account, db, session, settings, twoFactor, user } from "@/db";
import { act, ok, read } from "@/lib/action";
import { auth } from "@/lib/auth";
import { randomCode, secret } from "@/lib/ids";
import { diff, logChange } from "@/lib/log";
import { can, isRole, RIGHT_KEYS } from "@/lib/rights";
import { getMe, need } from "@/lib/session";
import { saveSettings } from "@/lib/settings";
import { optUid, opt, str, z } from "@/lib/zod";

const email = z.string().trim().toLowerCase().pipe(z.email("Die E-Mail-Adresse ist nicht lesbar."));
const password = z.string().min(10, "Das Passwort braucht mindestens 10 Zeichen.").max(128, "Das Passwort ist zu lang.");

async function insertUser(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], u: { name: string; email: string; role: string; password: string; mustChange: boolean; contactId?: string | null; phone?: string | null; extraRights?: string[] }) {
  const id = secret(16);
  await tx.insert(user).values({ id, name: u.name, email: u.email, emailVerified: true, role: u.role, mustChangePassword: u.mustChange, contactId: u.contactId, phone: u.phone, extraRights: u.extraRights ?? [] });
  await tx.insert(account).values({ id: secret(16), accountId: id, providerId: "credential", userId: id, password: await hashPassword(u.password) });
  return id;
}
/** Ersteinrichtung: legt genau einmal den ersten Admin an. */
export const setupAdmin = act(async (fd) => {
  const d = read(z.object({ code: z.string().trim(), company: str("Der Firmenname"), name: str("Der Name"), email, password, password2: z.string() }), fd);
  if (d.password !== d.password2) throw new Error("Die beiden Passwörter sind nicht gleich.");
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7236)`);
    const [{ n }] = await tx.select({ n: count() }).from(user);
    if (n > 0) throw new Error("Standby ist schon eingerichtet. Melde dich an.");
    const [s] = await tx.select().from(settings).where(eq(settings.key, "setupCode"));
    if (!s || s.value !== d.code) throw new Error("Der Einrichtungscode stimmt nicht. Du findest ihn im Protokoll des Containers.");
    const id = await insertUser(tx, { ...d, role: "admin", mustChange: false });
    await saveSettings({ company: d.company, owner: d.name, email: d.email, calendarToken: secret(18) }, tx);
    await tx.delete(settings).where(eq(settings.key, "setupCode"));
    await logChange(tx, { id, name: d.name }, "benutzer", id, "eingerichtet");
  });
  await auth.api.signInEmail({ body: { email: d.email, password: d.password }, headers: await headers() });
  return ok("Willkommen bei Standby.", "/");
});

const rightsFrom = (fd: FormData) => fd.getAll("extra").map(String).filter((r) => (RIGHT_KEYS as string[]).includes(r) && r !== "benutzer");
const userShape = z.object({ name: str("Der Name"), email, role: z.string().refine(isRole, "Wähle eine Rolle."), phone: opt, contactId: optUid });
export const createUser = act(async (fd) => {
  const me = await need("benutzer"), d = read(userShape, fd), pw = `${randomCode(4)}-${randomCode(4)}-${randomCode(4)}`;
  const id = await db.transaction(async (tx) => { const id = await insertUser(tx, { ...d, password: pw, mustChange: true, extraRights: rightsFrom(fd) }); await logChange(tx, me, "benutzer", id, "angelegt", { name: d.name, rolle: d.role }); return id; });
  return ok(`${d.name} ist angelegt.`, undefined, { id, email: d.email, password: pw });
});
async function lastAdmin(id: string) {
  const [{ n }] = await db.select({ n: count() }).from(user).where(and(eq(user.role, "admin"), eq(user.active, true), ne(user.id, id)));
  return n === 0;
}
export const updateUser = act(async (fd) => {
  const me = await need("benutzer"), id = String(fd.get("id")), d = read(userShape, fd), extraRights = rightsFrom(fd);
  const [old] = await db.select().from(user).where(eq(user.id, id));
  if (!old) throw new Error("Diesen Benutzer gibt es nicht mehr.");
  if (old.role === "admin" && d.role !== "admin" && (await lastAdmin(id))) throw new Error("Das ist der letzte Admin. Gib zuerst jemand anderem die Rolle Admin.");
  await db.update(user).set({ ...d, extraRights, updatedAt: new Date() }).where(eq(user.id, id));
  await logChange(db, me, "benutzer", id, "geändert", diff(old as Record<string, unknown>, { ...d, extraRights }));
  return ok("Gespeichert.");
});
export const setUserActive = act(async (fd) => {
  const me = await need("benutzer"), id = String(fd.get("id")), active = fd.get("active") === "true";
  if (id === me.id) throw new Error("Dich selbst kannst du nicht sperren.");
  if (!active && (await lastAdmin(id))) throw new Error("Das ist der letzte aktive Admin.");
  await db.update(user).set({ active }).where(eq(user.id, id));
  if (!active) await db.delete(session).where(eq(session.userId, id));
  await logChange(db, me, "benutzer", id, active ? "freigegeben" : "gesperrt");
  return ok(active ? "Das Konto ist wieder aktiv." : "Das Konto ist gesperrt und überall abgemeldet.");
});
export const resetPassword = act(async (fd) => {
  const me = await need("benutzer"), id = String(fd.get("id")), pw = `${randomCode(4)}-${randomCode(4)}-${randomCode(4)}`;
  await db.update(account).set({ password: await hashPassword(pw), updatedAt: new Date() }).where(and(eq(account.userId, id), eq(account.providerId, "credential")));
  await db.update(user).set({ mustChangePassword: true }).where(eq(user.id, id));
  await db.delete(session).where(eq(session.userId, id));
  await logChange(db, me, "benutzer", id, "passwort zurückgesetzt");
  return ok("Neues Startpasswort erstellt.", undefined, { password: pw });
});
export const reset2fa = act(async (fd) => {
  const me = await need("benutzer"), id = String(fd.get("id"));
  await db.delete(twoFactor).where(eq(twoFactor.userId, id));
  await db.update(user).set({ twoFactorEnabled: false }).where(eq(user.id, id));
  await db.delete(session).where(eq(session.userId, id));
  await logChange(db, me, "benutzer", id, "zwei-faktor zurückgesetzt");
  return ok("Zwei-Faktor-Anmeldung ist zurückgesetzt.");
});
/** Eigenes Passwort ändern, auch beim ersten Anmelden mit Startpasswort. */
export const changeOwnPassword = act(async (fd) => {
  const me = await getMe();
  if (!me) throw new Error("Bitte melde dich neu an.");
  const d = read(z.object({ current: z.string().min(1, "Das bisherige Passwort fehlt."), password, password2: z.string() }), fd);
  if (d.password !== d.password2) throw new Error("Die beiden neuen Passwörter sind nicht gleich.");
  if (d.password === d.current) throw new Error("Das neue Passwort muss sich vom alten unterscheiden.");
  try { await auth.api.changePassword({ body: { currentPassword: d.current, newPassword: d.password, revokeOtherSessions: true }, headers: await headers() }); } catch { throw new Error("Das bisherige Passwort stimmt nicht."); }
  await db.update(user).set({ mustChangePassword: false }).where(eq(user.id, me.id));
  await logChange(db, me, "benutzer", me.id, "passwort geändert");
  return ok("Dein Passwort ist geändert.", me.mustChangePassword ? (me.role === "mietkunde" ? "/shop" : can(me, "projekte.sehen") ? "/" : "/projekte") : undefined);
});
export const signOut = act(async () => { await auth.api.signOut({ headers: await headers() }); return ok(undefined, "/login"); });
