import { defineConfig } from "@playwright/test";
/** Startet eine frische Datenbank und den fertigen Build. Vorher: npm run build */
const db = process.env.TEST_DATABASE_URL ?? "postgres://standby:standby@localhost:5432/standby_test";
const env = { DATABASE_URL: db, PORT: "3100", HOSTNAME: "127.0.0.1", PUBLIC_URL: "http://localhost:3100", AUTH_SECRET: "nur-fuer-automatische-tests-0123456789", SETUP_CODE: "test-code", DATA_DIR: "/tmp/standby-e2e", E2E: "1" };
export default defineConfig({
  testDir: "tests/e2e", workers: 1, fullyParallel: false, timeout: 45_000, reporter: process.env.CI ? "github" : "list",
  use: { baseURL: env.PUBLIC_URL, locale: "de-DE", timezoneId: "Europe/Berlin", trace: "retain-on-failure", screenshot: "only-on-failure", launchOptions: process.env.CHROME ? { executablePath: process.env.CHROME } : {} },
  webServer: { command: "tsx tests/e2e/start.ts", url: `${env.PUBLIC_URL}/api/health`, env, reuseExistingServer: false, timeout: 60_000 },
});
