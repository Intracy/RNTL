/** Bringt die Datenbank auf den aktuellen Stand und nennt beim ersten Start den Einrichtungscode. */
import { count, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool, settings, user } from "../src/db";
import { secret } from "../src/lib/ids";

for (let i = 1; ; i++) {
  try { await pool.query("select 1"); break; } catch (e) { if (i === 30) throw e; await new Promise((r) => setTimeout(r, 1000)); }
}
await migrate(db, { migrationsFolder: process.env.MIGRATIONS_DIR || "./drizzle" });
const [{ n }] = await db.select({ n: count() }).from(user);
if (n === 0) {
  const [old] = await db.select().from(settings).where(eq(settings.key, "setupCode"));
  const code = process.env.SETUP_CODE || (old?.value as string) || secret(9);
  await db.insert(settings).values({ key: "setupCode", value: code }).onConflictDoUpdate({ target: settings.key, set: { value: code } });
  console.log(`\n  standby.  Bereit für die Einrichtung\n  Öffne ${process.env.PUBLIC_URL || "http://localhost:3000"}/setup\n  Einrichtungscode: ${code}\n`);
} else await db.delete(settings).where(eq(settings.key, "setupCode"));
await pool.end();
