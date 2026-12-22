/** Notfall am Server: npm run admin -- passwort name@firma.de   Setzt ein neues Startpasswort und schaltet Zwei-Faktor aus. */
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { account, db, pool, session, twoFactor, user } from "../src/db";
import { randomCode } from "../src/lib/ids";
const [cmd, mail] = process.argv.slice(2), [u] = mail ? await db.select().from(user).where(eq(user.email, mail.toLowerCase())) : [];
if (cmd !== "passwort" || !u) { console.log(mail ? "Diese E-Mail-Adresse gibt es nicht." : "Aufruf: passwort <E-Mail-Adresse>"); process.exitCode = 1; }
else { const pw = `${randomCode(4)}-${randomCode(4)}-${randomCode(4)}`; await db.update(account).set({ password: await hashPassword(pw) }).where(eq(account.userId, u.id)); await db.delete(twoFactor).where(eq(twoFactor.userId, u.id)); await db.update(user).set({ mustChangePassword: true, twoFactorEnabled: false, active: true }).where(eq(user.id, u.id)); await db.delete(session).where(eq(session.userId, u.id)); console.log(`Startpasswort für ${u.name}: ${pw}`); }
await pool.end();
