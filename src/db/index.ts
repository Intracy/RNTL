import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const g = globalThis as unknown as { rntlPool?: Pool };
export const pool = (g.rntlPool ??= new Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://rntl:rntl@localhost:5432/rntl", max: 10, options: "-c timezone=Europe/Berlin" }));
export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Q = typeof db | Tx;
export * from "./schema";
