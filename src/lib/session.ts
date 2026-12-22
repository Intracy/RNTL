import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, user } from "@/db";
import { auth } from "./auth";
import { can, type Right } from "./rights";
import { getSettings } from "./settings";

export type Me = typeof user.$inferSelect;
export const getMe = cache(async (): Promise<Me | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const [u] = await db.select().from(user).where(eq(user.id, s.user.id));
  return u?.active ? u : null;
});
/** Für Seiten: leitet um, wenn die Anmeldung fehlt oder das Recht nicht reicht. */
export async function pageUser(right?: Right): Promise<Me> {
  const me = await getMe();
  if (!me) redirect("/login");
  if (me.mustChangePassword) redirect("/konto?hinweis=passwort");
  if (!me.twoFactorEnabled && me.role !== "mietkunde" && (await getSettings()).require2fa) redirect("/konto?hinweis=2fa");
  if (right && !can(me, right)) redirect(me.role === "mietkunde" ? "/shop" : "/kein-zugriff");
  return me;
}
export class Denied extends Error { constructor(message: string, readonly status = 403) { super(message); } }
/** Für Aktionen und Schnittstellen: wirft, statt umzuleiten. */
export async function need(right?: Right): Promise<Me> {
  const me = await getMe();
  if (!me || me.mustChangePassword) throw new Denied("Bitte melde dich neu an.", 401);
  if (!me.twoFactorEnabled && me.role !== "mietkunde" && (await getSettings()).require2fa) throw new Denied("Richte zuerst die Zwei-Faktor-Anmeldung ein.");
  if (right && !can(me, right)) throw new Denied("Dafür fehlt dir das Recht.");
  return me;
}
export { can };
