import path from "node:path";
import { defineConfig } from "vitest/config";
export default defineConfig({ resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } }, test: { include: ["tests/**/*.test.ts"], fileParallelism: false, env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://rntl:rntl@localhost:5432/rntl_test", DATA_DIR: "/tmp/rntl-test" } } });
