import { describe, expect, it } from "vitest";
import { compatHints, itemState, parseScan } from "@/lib/domain";
import { depreciate, estimateMarket } from "@/lib/depreciation";
import { parseCsv, toCsv } from "@/lib/csv";
import { checkFirmware, compareVersions, firmwareView, isoDate, MODULES, pageText } from "@/lib/firmware";
import { addMonths, eur, parseEur, range } from "@/lib/format";
import { randomCode } from "@/lib/ids";
import sharp from "sharp";
import { code128, labelPng } from "@/lib/label";
import { isPrivateIp } from "@/lib/net";
import { factorFor, priceOffer } from "@/lib/pricing";
import { parseEInvoice } from "@/lib/receipts";
import { can, RIGHT_KEYS } from "@/lib/rights";
import { invoiceBody } from "@/lib/sevdesk";
import { suggestByRules } from "@/lib/ai";
import type { models } from "@/db/schema";

describe("Abschreibung", () => {
  it("rechnet das Beispiel aus dem Konzept: 4.200 €, Juli 2024", () => {
    const d = depreciate(420000, "2024-07-15", "2026-12-31");
    expect(d).toMatchObject({ method: "linear", book: 270000, pct: 36, monthly: 5000, until: "2031-06", done: false });
    expect(d.yearly[0]).toEqual({ year: 2024, amount: 30000, rest: 390000 });
    expect(d.yearly.reduce((n, y) => n + y.amount, 0)).toBe(420000);
  });
  it("zieht bis 800 € sofort ab, darüber linear", () => { expect(depreciate(80000, "2026-05-02", "2026-05-03")).toMatchObject({ method: "gwg", book: 0, done: true }); expect(depreciate(80001, "2026-05-02", "2026-05-03").method).toBe("linear"); });
  it("erlaubt degressiv nur im gesetzlichen Zeitraum und endet bei null", () => { expect(depreciate(420000, "2025-06-30", "2026-12-31", "degressiv").method).toBe("linear"); const d = depreciate(420000, "2026-01-10", "2026-12-31", "degressiv"); expect(d.book).toBe(294000); expect(d.yearly.at(-1)!.rest).toBe(0); expect(d.yearly).toHaveLength(7); });
  it("verteilt den Sammelposten auf fünf volle Jahre", () => { expect(depreciate(100000, "2026-11-01", "2026-12-31", "sammel").book).toBe(80000); expect(depreciate(100000, "2026-11-01", "2030-01-01", "sammel").book).toBe(0); });
  it("schätzt den Marktwert mit Alter und Zustand niedriger", () => { const a = estimateMarket(420000, "2024-07-15", "2026-12-22", "A"); expect(a).toBeLessThan(420000 * 0.85); expect(estimateMarket(420000, "2024-07-15", "2026-12-22", "C")).toBeLessThan(a); });
});
describe("Preise", () => {
  const o = { startsOn: "2027-01-08", endsOn: "2027-01-10", vatRate: 19 };
  it("rechnet drei Tage zum 2,5-fachen Tagespreis", () => { const q = priceOffer([{ category: "Kamera", title: "FX3", qty: 1, dayPrice: 34000 }], [{ title: "Regie", qty: 3, unit: "Tag", price: 65000 }], o); expect(q).toMatchObject({ days: 3, factor: 2.5, gear: 85000, services: 195000, net: 280000, vat: 53200, gross: 333200 }); });
  it("gibt Nachlass nur auf Technik und beachtet Pauschalen", () => { const l = [{ category: "Kamera", title: "A", qty: 2, dayPrice: 10000 }, { category: "Licht", title: "B", qty: 1, dayPrice: 1000 }]; expect(priceOffer(l, [{ title: "x", qty: 1, unit: "Tag", price: 10000 }], { ...o, discountPct: 10 }).net).toBe(52500 - 5250 + 10000); expect(priceOffer(l, [], { ...o, categoryPrices: { Kamera: 30000 } }).net).toBe(32500); expect(priceOffer(l, [], { ...o, flatNet: 12345 }).net).toBe(12345); });
  it("verlängert die Staffel", () => { expect(factorFor(7)).toBe(4); expect(factorFor(10)).toBe(5.2); });
});
describe("Status", () => {
  const b = (state: "angefragt" | "reserviert" | "gepackt" | "draussen", x = {}) => ({ state, startsOn: "2027-01-08", endsOn: "2027-01-10", qty: 1, returnedQty: 0, projectId: "p", projectName: "P", ...x }), i = { base: "ok" as const, quantity: 1, bulk: false }, t = "2026-12-22";
  it("leitet genau einen Status ab", () => { expect(itemState(i, [], t).status).toBe("STANDBY"); expect(itemState(i, [b("angefragt")], t).status).toBe("STANDBY"); expect(itemState(i, [b("reserviert")], t).status).toBe("ON CUE"); expect(itemState(i, [b("gepackt")], t).status).toBe("READY"); expect(itemState(i, [b("draussen")], t).status).toBe("LIVE"); expect(itemState({ ...i, base: "wrap" }, [b("reserviert")], t).status).toBe("WRAP"); expect(itemState({ ...i, base: "service" }, [], t).status).toBe("SERVICE"); expect(itemState({ ...i, archived: true }, [], t).status).toBe("OFFLINE"); });
  it("nennt Überfälliges und zählt Mengen getrennt", () => { expect(itemState(i, [b("draussen", { startsOn: "2026-12-01", endsOn: "2026-12-10" })], t).info).toMatch(/überfällig/); const s = itemState({ ...i, quantity: 20, bulk: true }, [b("draussen", { qty: 6 })], t); expect(s.counts).toMatchObject({ STANDBY: 14, LIVE: 6 }); expect(s.status).toBe("STANDBY"); });
});
describe("Scannen", () => {
  it("versteht Adresse, Nummer und Strichcode", () => { expect(parseScan("HTTPS://RNTL.EXAMPLE/7K4QX")).toBe("7K4QX"); expect(parseScan("https://rntl.example/g/7k4qx?x=1")).toBe("7K4QX"); expect(parseScan(" kb020 ")).toBe("KB020"); });
  it("erzeugt Codes ohne verwechselbare Zeichen", () => { for (let n = 0; n < 300; n++) expect(randomCode()).toMatch(/^[2-9A-HJKMNP-Z]{5}$/); });
  it("bildet Code 128 mit Start, Prüfziffer und Stopp", () => { expect(code128("KB020")).toHaveLength(11 * 7 + 13); });
  it("druckt Etiketten im exakten Raster des Druckers", async () => { const d = { number: "KB-020", name: "SDI 10 m", url: "HTTPS://RNTL.EXAMPLE/7K4QX" }, size = async (s: "40x20" | "42x30" | "24x20") => { const b = await labelPng(s, "strich", d); return [b.readUInt32BE(16), b.readUInt32BE(20)]; }; expect(await size("40x20")).toEqual([472, 236]); expect(await size("42x30")).toEqual([496, 354]); expect(await size("24x20")).toEqual([283, 236]); });
  it("tauscht auf Wunsch nur das Logo, nie den QR-Code", async () => {
    const d = { number: "K-001", name: "Sony FX3", url: "HTTPS://RNTL.EXAMPLE/7K4QX" };
    for (const [s, qrSide] of [["40x20", 222], ["50x30", 346]] as const) {
      const [a, b] = await Promise.all((["rntl", "lndnr"] as const).map(async (l) => sharp(await labelPng(s, "qr", d, l)).grayscale().raw().toBuffer({ resolveWithObject: true })));
      const { width: w, height: h } = a.info, diff = [...a.data].flatMap((v, i) => (v !== b.data[i] ? [i % w] : [])), edge = Array.from({ length: h }, (_, y) => b.data[y * w + w - 6]);
      expect(diff.length).toBeGreaterThan(200); expect(Math.min(...diff)).toBeGreaterThan(qrSide); expect(edge.every((v) => v === 255)).toBe(true);
    }
  });
});
describe("Kompatibilität", () => { it("warnt bei falschem Mount und fehlendem Akku", () => { const l = (name: string, category: string, x = {}) => ({ modelId: name, name, category, qty: 1, ...x }); const h = compatHints([l("FX3", "Kamera", { mount: "E-Mount", batteryType: "V-Mount" }), l("Cine", "Optik", { mount: "PL-Mount" })]); expect(h.join(" ")).toMatch(/Cine hat PL-Mount/); expect(h.join(" ")).toMatch(/FX3 fehlt ein Objektiv/); expect(h.join(" ")).toMatch(/der Akku fehlt/); expect(compatHints([l("FX3", "Kamera", { mount: "E-Mount" }), l("GM", "Optik", { mount: "E-Mount" }), l("Mic", "Ton")])).toEqual([]); }); });
describe("Firmware", () => {
  const sony = "<li>ILME-FX3 System Software (Firmware) Update Ver. 7.02</li><p>Release Date: 17/03/2026</p>", bmd = "<div>DaVinci Resolve 21.2.2 Update</div><div>09 Dec 2026</div><h3>ATEM Switchers 11.0.2 SDK</h3><h3>ATEM Switchers 11.0.2 Update</h3><p>12 Dec 2026</p>", dji = "<a>DJI Mic 2 Firmware v04.05.01.11(Receiver)</a><span>2024-08-09</span>";
  it("liest Sony, Blackmagic Design und DJI", () => { expect(MODULES.sony.find(pageText(sony), "")).toEqual({ version: "7.02", date: "2026-03-17" }); expect(MODULES.blackmagic.find(pageText(bmd), "ATEM Switchers")).toEqual({ version: "11.0.2", date: "2026-12-12" }); expect(MODULES.dji.find(pageText(dji), "")).toEqual({ version: "04.05.01.11", date: "2024-08-09" }); });
  it("meldet fehlgeschlagene Prüfungen, statt still aktuell zu zeigen", async () => { const m = { manufacturer: "Sony", name: "FX3", firmwareUrl: "https://x.example", firmwareLatest: "7.01" } as typeof models.$inferSelect; const r = await checkFirmware(m, async () => "<p>Seite umgezogen</p>"); expect(r.firmwareState).toBe("fehler"); expect(firmwareView({ ...m, ...r } as typeof m, "7.01").text).toBe("Prüfung fehlgeschlagen"); });
  it("bemerkt Änderungen auf Seiten ohne Modul", async () => { const m = { manufacturer: "Andere", name: "X", firmwareUrl: "https://x.example" } as typeof models.$inferSelect, a = await checkFirmware(m, async () => "eins"); expect(a.firmwareState).toBe("ok"); expect((await checkFirmware({ ...m, ...a } as typeof m, async () => "zwei")).firmwareState).toBe("geaendert"); });
  it("vergleicht Versionen als Zahlen", () => { expect(compareVersions("10.2", "9.9")).toBeGreaterThan(0); expect(compareVersions("v4.0", "4.0.0")).toBe(0); expect(isoDate("03/17/2026")).toBe("2026-03-17"); });
});
describe("Rollen", () => {
  it("lässt nur Admins Benutzer verwalten", () => { for (const role of ["disposition", "lager", "crew", "mietkunde", "unbekannt"]) expect(can({ role }, "benutzer")).toBe(false); for (const r of RIGHT_KEYS) expect(can({ role: "admin" }, r)).toBe(true); });
  it("verbirgt Werte, bis ein Zusatzrecht vergeben ist", () => { expect(can({ role: "disposition" }, "werte")).toBe(false); expect(can({ role: "disposition", extraRights: ["werte"] }, "werte")).toBe(true); expect(can({ role: "mietkunde", extraRights: ["werte"] }, "werte")).toBe(false); expect(can({ role: "admin", active: false }, "scan")).toBe(false); });
});
describe("Belege und Zahlen", () => {
  const cii = `<rsm:CrossIndustryInvoice xmlns:rsm="a" xmlns:ram="b" xmlns:udt="c"><rsm:ExchangedDocument><ram:ID>4471</ram:ID><ram:IssueDateTime><udt:DateTimeString format="102">20261218</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument><rsm:SupplyChainTradeTransaction><ram:IncludedSupplyChainTradeLineItem><ram:SpecifiedTradeProduct><ram:Name>Sony FX3</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="C62">1</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>3780.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem><ram:ApplicableHeaderTradeAgreement><ram:SellerTradeParty><ram:Name>Fotohaus Beispiel</ram:Name></ram:SellerTradeParty></ram:ApplicableHeaderTradeAgreement><ram:ApplicableHeaderTradeSettlement><ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:TaxBasisTotalAmount>3780.00</ram:TaxBasisTotalAmount><ram:GrandTotalAmount>4498.20</ram:GrandTotalAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation></ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>`;
  it("liest E-Rechnungen in beiden Formaten", () => { expect(parseEInvoice(cii)).toMatchObject({ dealer: "Fotohaus Beispiel", number: "4471", date: "2026-12-18", net: 378000, gross: 449820, lines: [{ title: "Sony FX3", qty: 1, net: 378000 }] }); expect(parseEInvoice(`<Invoice><cbc:ID>9</cbc:ID><cbc:IssueDate>2026-12-01</cbc:IssueDate><cac:AccountingSupplierParty><cac:Party><cac:PartyName><cbc:Name>Laden</cbc:Name></cac:PartyName></cac:Party></cac:AccountingSupplierParty><cac:LegalMonetaryTotal><cbc:TaxExclusiveAmount currencyID="EUR">10.5</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">12.5</cbc:TaxInclusiveAmount></cac:LegalMonetaryTotal></Invoice>`)).toMatchObject({ dealer: "Laden", net: 1050, gross: 1250 }); expect(parseEInvoice("<html/>")).toBeNull(); });
  it("liest und schreibt deutsche Beträge", () => { expect([parseEur("1.234,50"), parseEur("1234.5"), parseEur("4.200"), parseEur("abc"), parseEur("")]).toEqual([123450, 123450, 420000, null, null]); expect(eur(420000)).toMatch(/4\.200,00/); expect(addMonths("2026-01-31", 1)).toBe("2026-02-28"); expect(range("2027-01-08", "2027-01-10")).toBe("8. bis 10. Januar"); });
  it("schützt CSV vor Formeln und liest Anführungszeichen", () => { expect(toCsv(["a"], [["=1+1"]])).toContain("'=1+1"); expect(parseCsv('Modell;Notiz\r\n"FX3";"a;b ""c"""\r\n')).toEqual([{ modell: "FX3", notiz: 'a;b "c"' }]); });
  it("baut einen sevdesk-Entwurf, dessen Summe stimmt", () => { const s = priceOffer([{ category: "Kamera", title: "FX3", qty: 2, dayPrice: 9500 }], [{ title: "Regie", qty: 3, unit: "Tag", price: 65000 }], { startsOn: "2027-01-08", endsOn: "2027-01-10", vatRate: 19, discountPct: 10 }), b = invoiceBody({ contactId: "1", userId: "2", title: "T", from: "2027-01-08", to: "2027-01-10", address: "", taxRule: "1", snapshot: s, flat: false }); expect(b.invoice.status).toBe(100); expect(Math.round(b.invoicePosSave.reduce((n, p) => n + p.price * p.quantity, 0) * 100)).toBe(s.net); });
});
describe("Sicherheit und Vorschläge", () => {
  it("erkennt Adressen im eigenen Netz", () => { for (const ip of ["127.0.0.1", "10.1.1.1", "192.168.178.1", "172.20.0.1", "169.254.169.254", "::1", "fe80::1", "::ffff:10.0.0.1", "100.100.1.1"]) expect(isPrivateIp(ip)).toBe(true); expect(isPrivateIp("93.184.216.34")).toBe(false); });
  it("macht aus einem Briefing auch ohne KI eine Liste", () => { const s = suggestByRules("Livestream am 21. Januar mit zwei Kameras, Moderator und Gast. Brauchen wir einen Teleprompter?", [["c", "FX3", "Kamera", 2], ["o", "24-70", "Optik", 1], ["t", "Mic", "Ton", 1], ["v", "ATEM Mini", "Video", 1], ["k", "SDI-Kabel", "Kabel", 20]].map(([id, name, category, free]) => ({ id, name, category, free }) as { id: string; name: string; category: string; free: number })); expect(s.vorschlag.find((v) => v.id === "c")?.menge).toBe(2); expect(s.vorschlag.find((v) => v.id === "k")?.menge).toBe(4); expect(s.fehlt).toEqual(["Teleprompter"]); });
});
