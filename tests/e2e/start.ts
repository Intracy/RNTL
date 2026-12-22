import { spawn, spawnSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import pg from "pg";
const c = new pg.Client(process.env.DATABASE_URL); await c.connect(); await c.query("drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade"); await c.end();
rmSync(process.env.DATA_DIR!, { recursive: true, force: true });
if (spawnSync("npx", ["tsx", "scripts/migrate.ts"], { stdio: "inherit" }).status) process.exit(1);
cpSync("public", ".next/standalone/public", { recursive: true }); cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
const p = spawn("node", [".next/standalone/server.js"], { stdio: "inherit" }); for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => p.kill(s)); p.on("exit", (n) => process.exit(n ?? 0));
