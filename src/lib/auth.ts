import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor as twoFactorPlugin } from "better-auth/plugins/two-factor";
import { eq } from "drizzle-orm";
import { account, db, session, twoFactor, user, verification } from "@/db";

const url = process.env.PUBLIC_URL || "http://localhost:3000";
const building = process.env.NEXT_PHASE === "phase-production-build";
if (process.env.NODE_ENV === "production" && !building && (process.env.AUTH_SECRET ?? "").length < 32) throw new Error("AUTH_SECRET fehlt oder ist kürzer als 32 Zeichen. Siehe .env.example.");

export const auth = betterAuth({
  appName: "Standby",
  baseURL: url,
  secret: process.env.AUTH_SECRET || "nur-fuer-die-entwicklung-nicht-verwenden",
  trustedOrigins: [url, ...(process.env.TRUSTED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean)],
  database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification, twoFactor } }),
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 10 },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  rateLimit: { enabled: process.env.NODE_ENV === "production" && process.env.E2E !== "1", window: 60, max: 100, customRules: { "/sign-in/email": { window: 60, max: 8 }, "/two-factor/*": { window: 60, max: 8 } } },
  user: { changeEmail: { enabled: false }, deleteUser: { enabled: false } },
  advanced: { cookiePrefix: "standby" },
  databaseHooks: {
    session: { create: {
      before: async (s) => { const [u] = await db.select({ active: user.active }).from(user).where(eq(user.id, s.userId)); return u?.active ? undefined : false; },
      after: async (s) => { await db.update(user).set({ lastLoginAt: new Date() }).where(eq(user.id, s.userId)); },
    } },
  },
  plugins: [twoFactorPlugin({ issuer: "Standby" }), nextCookies()],
});
