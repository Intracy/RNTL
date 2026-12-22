import { createHmac } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

/** Ein kompletter Durchlauf vom leeren System bis zur unterschriebenen Miete. Die Schritte bauen aufeinander auf. */
test.describe.configure({ mode: "serial" });
const ADMIN = { mail: "admin@test.example", pw: "ein-langes-passwort" }, LAGER = { mail: "lager@test.example", pw: "noch-ein-passwort" };
const plus = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
async function login(p: Page, mail: string, pw: string) { await p.goto("/login"); await p.getByLabel("E-Mail-Adresse").fill(mail); await p.getByLabel("Passwort", { exact: true }).fill(pw); await p.getByRole("button", { name: "Anmelden" }).click(); await p.waitForURL((u) => !u.pathname.startsWith("/login")); }
const as = async (b: Browser, who = ADMIN) => { const c = await b.newContext({ locale: "de-DE" }), p = await c.newPage(); await login(p, who.mail, who.pw); return p; };
/** Rechnet den sechsstelligen Code wie eine Authenticator-App (RFC 6238). */
function totp(key: string) { const bits = [...key].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join(""), k = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))), t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac("sha1", k).update(t).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); }
let start = "", project = "";

test("Einrichtung verlangt den Code und legt genau einen Admin an", async ({ page }) => {
  await page.goto("/"); await expect(page).toHaveURL(/\/setup$/);
  const fill = async (code: string) => { await page.getByLabel("Einrichtungscode").fill(code); await page.getByLabel("Firma").fill("Testverleih"); await page.getByLabel("Dein Name").fill("Ada Admin"); await page.getByLabel("E-Mail-Adresse").fill(ADMIN.mail); await page.getByLabel("Passwort", { exact: true }).fill(ADMIN.pw); await page.getByLabel("Passwort wiederholen").fill(ADMIN.pw); await page.getByRole("button", { name: "Standby einrichten" }).click(); };
  await fill("falsch"); await expect(page.locator("p[role=alert]").first()).toContainText(/Code/i);
  await fill("test-code"); await expect(page).not.toHaveURL(/setup/); await page.goto("/setup"); await expect(page).not.toHaveURL(/setup/);
});
test("Admin legt Benutzer mit Rolle an, das Startpasswort muss geändert werden", async ({ browser }) => {
  const p = await as(browser); await p.goto("/einstellungen/benutzer"); const box = p.locator("aside");
  await box.getByLabel("Name", { exact: true }).fill("Lena Lager"); await box.getByLabel("E-Mail-Adresse").fill(LAGER.mail); await box.getByLabel("Rolle").selectOption("lager"); await box.getByRole("button", { name: "Anlegen" }).click();
  start = (await box.locator("code").innerText()).trim(); expect(start.length).toBeGreaterThan(9);
  const c = await browser.newContext(), l = await c.newPage(); await login(l, LAGER.mail, start); await expect(l).toHaveURL(/konto/); await l.goto("/inventar"); await expect(l).toHaveURL(/konto/);
  await l.getByLabel(/Bisheriges Passwort|Startpasswort/).fill(start); await l.getByLabel("Neues Passwort", { exact: true }).fill(LAGER.pw); await l.getByLabel("Neues Passwort wiederholen").fill(LAGER.pw); await l.getByRole("button", { name: /speichern/i }).click(); await expect(l.getByText("Setze zuerst dein eigenes Passwort", { exact: false })).toHaveCount(0); await l.goto("/inventar"); await expect(l.getByRole("heading", { name: "Inventar", exact: true })).toBeVisible();
});
test("Rollen begrenzen Seiten und Daten", async ({ browser }) => {
  const l = await as(browser, LAGER);
  for (const path of ["/einstellungen/benutzer", "/insights", "/einstellungen"]) { await l.goto(path); await expect(l).toHaveURL(/kein-zugriff/); }
  expect((await l.request.get("/api/export?was=kontakte")).status()).toBe(403); expect((await l.request.get("/api/pdf/versicherung/alle")).status()).toBe(403);
  const anon = await (await browser.newContext()).newPage(); for (const path of ["/", "/inventar", "/live", "/connect"]) { await anon.goto(path); await expect(anon).toHaveURL(/login/); } expect((await anon.request.get("/api/export")).status()).toBe(401); expect((await anon.request.get("/api/v1/geraete")).status()).toBe(401);
});
test("Der letzte Admin kann sich nicht selbst aussperren", async ({ browser }) => {
  const p = await as(browser); await p.goto("/einstellungen/benutzer"); await p.getByRole("link", { name: /Ada Admin/ }).click(); const box = p.locator("aside"); await expect(box.getByRole("heading", { name: "Ada Admin" })).toBeVisible(); await expect(box.getByRole("button", { name: "Konto sperren" })).toHaveCount(0);
  await box.getByLabel("Rolle").selectOption("crew"); await box.getByRole("button", { name: "Speichern" }).click(); await expect(p.getByText(/Admin/).last()).toBeVisible(); await p.reload(); await expect(p.locator("aside").getByLabel("Rolle")).toHaveValue("admin");
});
test("Inventar kommt aus einer CSV-Datei, Fehler übernehmen nichts", async ({ browser }) => {
  const p = await as(browser), head = "Inventarnummer;Hersteller;Modell;Kategorie;Menge;Kaufpreis netto;Kaufdatum;Tagespreis;Lagerort\n", up = async (t: string) => { await p.goto("/inventar/import"); await p.locator("input[type=file]").setInputFiles({ name: "liste.csv", mimeType: "text/csv", buffer: Buffer.from(t) }); await p.getByRole("button", { name: "Importieren" }).click(); };
  await up(head + "K-001;Sony;FX3;Kamera;1;4200;15.07.2024;95;Regal 1\nX-1;Marke;Ding;Quatsch;1;1;01.01.2025;1;\n"); await expect(p.getByText(/Zeile 3: Die Kategorie/).first()).toBeVisible();
  await up(head + "K-001;Sony;FX3;Kamera;1;4.200,00;15.07.2024;95;Regal 1\nK-002;Sony;FX3;Kamera;1;4.200,00;15.07.2024;95;Regal 1\n;Rode;Mic;Ton;1;300;2025-02-01;20;\nKB-020;Marke;SDI 10 m;Kabel;20;240;01.02.2025;3;Kabelwand\n"); await expect(p).toHaveURL(/ansicht=liste/); await expect(p.getByText("KB-020")).toBeVisible(); await expect(p.getByText("T-001")).toBeVisible();
  await p.goto("/inventar"); await p.getByText("K-001").click(); await p.getByRole("link", { name: "Wert", exact: true }).click(); await expect(p.getByText("4.200,00 € netto", { exact: false })).toBeVisible();
});
test("Packliste, Packen und Go-Live", async ({ browser }) => {
  const p = await as(browser); await p.goto("/projekte/neu"); await p.getByLabel("Name der Produktion").fill("Testdreh"); await p.getByLabel("Beginn, erster Tag").fill(plus(0)); await p.getByLabel("Ende, letzter Tag").fill(plus(1)); await p.getByRole("button", { name: "Anlegen", exact: true }).click(); await p.waitForURL(/projekte\/[0-9a-f-]{36}/); project = p.url().match(/[0-9a-f-]{36}/)![0];
  const add = async (n: string) => { await p.locator(".tile", { hasText: n }).getByRole("button", { name: "Hinzufügen" }).click(); await expect(p.locator(".tile", { hasText: n }).getByRole("button", { name: /mehr/ })).toBeVisible(); }; await add("FX3"); await add("SDI 10 m"); await expect(p.getByText("2 Teile").first()).toBeVisible();
  await p.goto(`/scan/${project}?modus=ausgabe`); const code = p.getByLabel("Nummer oder Code"); await code.fill("gibt-es-nicht"); await code.press("Enter"); await expect(p.getByText(/kenn|unbekannt|gibt es nicht|nicht gefunden/i).first()).toBeVisible();
  await code.fill("k001"); await code.press("Enter"); await expect(p.getByText("1 von 2", { exact: true })).toBeVisible(); await p.goto("/projekte"); await expect(p.getByRole("row", { name: /Testdreh/ })).not.toContainText("LIVE");
  await p.goto(`/scan/${project}?modus=ausgabe`); await p.getByLabel("Nummer oder Code").fill("KB-020"); await p.getByLabel("Nummer oder Code").press("Enter"); await expect(p.getByText("Gute Show!", { exact: false })).toBeVisible(); await p.goto("/live"); await expect(p.getByText("Testdreh")).toBeVisible();
});
test("Scannen geht ohne Netz weiter und gleicht später ab", async ({ browser }) => {
  const p = await as(browser, LAGER); await p.goto("/scan"); await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.goto(`/scan/${project}?modus=rueckgabe`); await p.reload(); await p.waitForLoadState("networkidle");
  await p.context().setOffline(true); await p.getByLabel("Nummer oder Code").fill("K-001"); await p.getByLabel("Nummer oder Code").press("Enter"); await expect(p.getByText("1 Scan ist auf diesem Gerät gespeichert.")).toBeVisible();
  await p.reload(); await expect(p.getByText("Testdreh").first()).toBeVisible(); await expect(p.getByText("1 von 2", { exact: true })).toBeVisible();
  await p.context().setOffline(false); await p.evaluate(() => dispatchEvent(new Event("online"))); await expect(p.getByText("gespeichert.", { exact: false })).toHaveCount(0, { timeout: 25_000 }); await p.goto("/inventar"); await expect(p.locator(".tile", { hasText: "K-001" })).toContainText("WRAP");
});
test("Rückgabe mit Schaden sperrt das Gerät", async ({ browser }) => {
  const p = await as(browser, LAGER); await p.goto(`/scan/${project}?modus=rueckgabe`); await p.getByText("Schaden melden").click(); await p.locator("select[name=code]").selectOption("K-001"); await p.getByLabel("Was ist kaputt?").fill("Display flackert"); await p.getByRole("button", { name: "Schaden speichern" }).click(); await expect(p.getByText(/gespeichert|gemeldet/i).first()).toBeVisible();
  await p.goto("/inventar"); await expect(p.locator(".tile", { hasText: "K-001" })).toContainText("SERVICE"); await p.goto("/care"); await expect(p.getByText("Display flackert")).toBeVisible();
});
test("Shop-Anfrage wird zugesagt und online unterschrieben", async ({ browser }) => {
  const p = await as(browser); await p.goto("/inventar/sets"); await p.getByRole("link", { name: "Sony FX3" }).click(); await p.getByText("Verleih", { exact: true }).click(); await p.getByLabel(/Shop/).first().check(); await p.getByRole("button", { name: "Speichern" }).first().click(); await expect(p.getByText(/gespeichert/i).first()).toBeVisible();
  await p.goto("/einstellungen/shop"); await p.getByLabel("Shop nimmt Anfragen an").check(); await p.locator("section", { hasText: "Rental-Shop" }).getByRole("button", { name: "Speichern" }).click(); await expect(p.getByText(/gespeichert/i).first()).toBeVisible();
  const c = await (await browser.newContext({ locale: "de-DE" })).newPage(); await c.goto(`/shop?von=${plus(10)}&bis=${plus(12)}`); await c.locator("article", { hasText: "FX3" }).getByRole("button", { name: "Hinzufügen" }).click(); await c.getByRole("button", { name: "Weiter zur Anfrage" }).click(); await c.getByLabel("Firma", { exact: true }).fill("Kundin GmbH"); await c.getByLabel("Dein Name").fill("Kira Kundin"); await c.getByLabel("E-Mail-Adresse").fill("kira@kundin.example"); await c.getByLabel("Wofür brauchst du die Technik?").fill("Interview"); await c.getByLabel(/Ich miete als/).check(); await c.getByLabel(/Mietbedingungen/).check(); await c.waitForTimeout(3200); await c.getByRole("button", { name: "Anfrage senden" }).click(); await expect(c).toHaveURL(/danke/);
  await c.goto(`/shop?von=${plus(11)}&bis=${plus(11)}`); await expect(c.locator("article", { hasText: "FX3" })).toContainText("Vergeben");
  await p.goto("/connect"); await p.getByRole("link", { name: "Ansehen", exact: true }).click(); await p.getByRole("button", { name: "Zusagen und Angebot senden" }).click(); await p.waitForTimeout(800); await p.goto("/einstellungen/schnittstellen"); const body = await p.locator("body").innerText(), code = body.match(/\/a\/([A-Z0-9]{10,})/)?.[1] ?? (await p.locator("body").innerHTML()).match(/\/a\/([A-Z0-9]{10,})/)![1];
  await c.goto(`/a/${code}`); await expect(c.getByText(/Gesamt mit Mehrwertsteuer/)).toBeVisible(); await c.getByLabel(/Mietbedingungen/).check(); await c.getByRole("button", { name: "Angebot annehmen" }).click(); await expect(c.locator("p[role=alert]").first()).toBeVisible();
  const pad = c.locator("canvas"); await pad.scrollIntoViewIfNeeded(); const b = (await pad.boundingBox())!; await c.mouse.move(b.x + 30, b.y + 50); await c.mouse.down(); await c.mouse.move(b.x + 90, b.y + 20, { steps: 6 }); await c.mouse.move(b.x + 160, b.y + 60, { steps: 6 }); await c.mouse.up(); await expect(c.getByLabel(/Mietbedingungen/)).toBeChecked(); await c.getByRole("button", { name: "Angebot annehmen" }).click(); await expect(c.getByText("Angenommen, vielen Dank!")).toBeVisible();
  const pdf = await c.request.get(`/api/pdf/angebot/${code}`); expect(pdf.status()).toBe(200); expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});
test("Schnittstelle liest mit Schlüssel und achtet auf Schreibrechte", async ({ browser }) => {
  const p = await as(browser); await p.goto("/einstellungen/schnittstellen"); await p.getByLabel("Wofür?").fill("Test"); await p.getByRole("button", { name: "Schlüssel erstellen" }).click(); const key = (await p.locator("code", { hasText: "stb_" }).innerText()).trim(), h = { Authorization: `Bearer ${key}` };
  const r = await p.request.get("/api/v1/geraete/KB-020", { headers: h }); expect(r.status()).toBe(200); expect(await r.json()).toMatchObject({ nummer: "KB-020", menge: 20 }); expect((await p.request.post("/api/v1/scan", { headers: h, data: { projekt: "x", code: "y", modus: "packen" } })).status()).toBe(403);
});
test("Zwei-Faktor-Anmeldung und Sperren wirken sofort", async ({ browser }) => {
  const l = await as(browser, LAGER); await l.goto("/konto"); await l.getByRole("button", { name: "Einrichten" }).click(); await l.getByLabel("Dein Passwort zur Bestätigung").fill(LAGER.pw); await l.getByRole("button", { name: "Weiter" }).click(); const key = (await l.getByText("Ohne Kamera:").innerText()).split(": ")[1].trim(); await l.getByLabel("Code aus der App").fill(totp(key)); await l.getByRole("button", { name: "Bestätigen" }).click(); await expect(l.getByRole("button", { name: "Ausschalten" })).toBeVisible();
  const c = await (await browser.newContext()).newPage(); await c.goto("/login"); await c.getByLabel("E-Mail-Adresse").fill(LAGER.mail); await c.getByLabel("Passwort", { exact: true }).fill(LAGER.pw); await c.getByRole("button", { name: "Anmelden" }).click(); await c.getByLabel(/Authenticator-App/).fill("000000"); await c.getByRole("button", { name: "Anmelden" }).click(); await expect(c.locator("p[role=alert]").first()).toBeVisible(); await c.getByLabel(/Authenticator-App/).fill(totp(key)); await c.getByRole("button", { name: "Anmelden" }).click(); await c.waitForURL((u) => !u.pathname.startsWith("/login"));
  const p = await as(browser); p.on("dialog", (d) => d.accept()); await p.goto("/einstellungen/benutzer"); await p.getByRole("link", { name: /Lena Lager/ }).click(); await p.getByRole("button", { name: "Konto sperren" }).click(); await p.locator("dialog[open], [role=dialog], [role=alertdialog]").getByRole("button").last().click({ timeout: 2000 }).catch(() => {}); await expect(p.getByRole("button", { name: "Konto freigeben" })).toBeVisible(); await c.goto("/inventar"); await expect(c).toHaveURL(/login/);
});
