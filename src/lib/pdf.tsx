import path from "node:path";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View, Rect, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import sharp from "sharp";
import { contacts, db, files, handovers, invoices, items, locations, models, offers, projects, reservations, type OfferSnapshot } from "@/db";
import { CATEGORY_NAMES, catColor, catOrder } from "./domain";
import { readStored } from "./files";
import { depreciate, type Method } from "./depreciation";
import { dLong, dNum, eur, range, today } from "./format";
import { loadSettings, type Settings } from "./settings";

const F = (p: string, w: number) => path.join(process.cwd(), "node_modules/@fontsource", p, "files", `${p}-latin-${w}-normal.woff`);
Font.register({ family: "Barlow", fonts: [400, 600].map((w) => ({ src: F("barlow", w), fontWeight: w as 400 })) });
Font.register({ family: "Cond", fonts: [600, 700].map((w) => ({ src: F("barlow-semi-condensed", w), fontWeight: w as 600 })) });
Font.registerHyphenationCallback((w) => [w]);
const s = StyleSheet.create({
  page: { fontFamily: "Barlow", fontSize: 10.5, lineHeight: 1.4, color: "#1e1e1f", paddingTop: 48, paddingBottom: 64, paddingHorizontal: 48 },
  h1: { fontFamily: "Cond", fontWeight: 600, fontSize: 25, lineHeight: 1.15, marginBottom: 4 }, h2: { fontFamily: "Cond", fontWeight: 600, fontSize: 14, marginTop: 18, marginBottom: 6 },
  row: { flexDirection: "row", borderTopWidth: 0.7, borderColor: "#c4c4c1", paddingVertical: 5, alignItems: "center" }, head: { flexDirection: "row", paddingVertical: 5, fontWeight: 600 },
  muted: { color: "#575755" }, right: { textAlign: "right" }, foot: { position: "absolute", left: 48, right: 48, bottom: 28, fontSize: 8.5, color: "#575755", flexDirection: "row", justifyContent: "space-between", gap: 20 },
});
const Logo = () => <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}><Svg width={22} height={22} viewBox="0 0 64 64"><Path d="M42 8.5H44.5A11 11 0 0 1 55.5 19.5V44.5A11 11 0 0 1 44.5 55.5H19.5A11 11 0 0 1 8.5 44.5V19.5A11 11 0 0 1 19.5 8.5H22" fill="none" stroke="#1e1e1f" strokeWidth={9} /><Rect x="27.5" y="4" width="9" height="30" fill="#f5362b" /></Svg><Text style={{ fontFamily: "Cond", fontWeight: 600, fontSize: 17 }}>standby.</Text></View>;
type Col = { t: string; w: number | string; right?: boolean };
const cell = (c: Col, v: ReactNode, k: number) => <View key={k} style={{ width: c.w as number, paddingRight: 8 }}>{typeof v === "string" || typeof v === "number" ? <Text style={c.right ? s.right : {}}>{v}</Text> : v}</View>;
const Table = ({ cols, rows }: { cols: Col[]; rows: ReactNode[][] }) => <View><View style={s.head} fixed>{cols.map((c, i) => cell(c, c.t, i))}</View>{rows.map((r, i) => <View key={i} style={s.row} wrap={false}>{r.map((v, k) => cell(cols[k], v, k))}</View>)}</View>;
const Tape = ({ c, t }: { c: string; t: string }) => <Text style={{ alignSelf: "flex-start", backgroundColor: catColor(c), fontFamily: "Cond", fontWeight: 700, fontSize: 9.5, paddingHorizontal: 5, paddingVertical: 1 }}>{t}</Text>;
const Sheet = ({ title, sub, st, children, brand = true }: { title: string; sub?: string; st: Settings; children: ReactNode; brand?: boolean }) => (
  <Document title={title} author={st.company} creator="Standby"><Page size="A4" style={s.page}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 26 }}>{brand ? <Logo /> : <Text style={{ fontFamily: "Cond", fontWeight: 600, fontSize: 17 }}>{st.company}</Text>}<Text style={s.muted}>{dLong(today())}</Text></View>
    <Text style={s.h1}>{title}</Text>{sub ? <Text style={[s.muted, { marginBottom: 14 }]}>{sub}</Text> : null}{children}
    <View style={s.foot} fixed><Text>{[st.company, st.address.replace(/\n/g, ", ")].filter(Boolean).join(", ")}</Text><Text render={({ pageNumber, totalPages }) => `Seite ${pageNumber} von ${totalPages}`} /></View>
  </Page></Document>
);
const full = (m: { manufacturer: string; name: string }) => [m.manufacturer, m.name].filter(Boolean).join(" ");
const nw = (i: typeof items.$inferSelect, m: typeof models.$inferSelect) => (m.replacementValue != null ? m.replacementValue * i.quantity : i.priceNet ?? 0);

async function projectRows(id: string) {
  const [p] = await db.select({ p: projects, c: contacts }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(projects.id, id));
  if (!p) return null;
  const rows = (await db.select({ r: reservations, i: items, m: models, l: locations }).from(reservations).innerJoin(items, eq(items.id, reservations.itemId)).innerJoin(models, eq(models.id, items.modelId)).leftJoin(locations, eq(locations.id, items.locationId)).where(eq(reservations.projectId, id)).orderBy(asc(items.number))).sort((a, b) => catOrder(a.m.category) - catOrder(b.m.category));
  return { ...p, rows };
}
export const OFFER_ROWS = (snap: OfferSnapshot, detail: string) => detail === "einzeln" ? snap.lines : detail === "kategorien" ? CATEGORY_NAMES.flatMap((c) => { const l = snap.lines.filter((x) => x.category === c); return l.length ? [{ category: c, title: `${l.reduce((n, x) => n + x.qty, 0)} Teile`, qty: 1, dayPrice: 0, total: l.reduce((n, x) => n + x.total, 0) }] : []; }) : [];

export async function offerPdf(o: typeof offers.$inferSelect): Promise<Buffer> {
  const st = await loadSettings(), [r] = await db.select({ p: projects, c: contacts }).from(projects).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(projects.id, o.projectId)), q = o.snapshot, rows = OFFER_ROWS(q, o.detail), flat = o.flatNet != null;
  const [sig] = o.signatureFileId ? await db.select().from(files).where(eq(files.id, o.signatureFileId)) : [], img = sig ? await readStored(sig.path).catch(() => null) : null;
  const sums: [string, string, boolean?][] = [...(o.detail === "gesamt" || flat ? [] : [[`Technik, ${q.days} ${q.days === 1 ? "Tag" : "Tage"} zum ${String(q.factor).replace(".", ",")}-fachen Tagespreis`, eur(q.gear)] as [string, string], ...(q.discount ? [[`Nachlass ${q.discountPct} %`, `−${eur(q.discount)}`] as [string, string]] : []), ...q.extras.map((e) => [`${e.title}, ${String(e.qty).replace(".", ",")} × ${e.unit} zu ${eur(e.price)}`, eur(e.total)] as [string, string])]), ["Netto", eur(q.net), true], [`${q.vatRate} % Mehrwertsteuer`, eur(q.vat)], ["Gesamt", eur(q.gross), true], ...(q.deposit ? [["Kaution bei Abholung", eur(q.deposit)] as [string, string]] : [])];
  return renderToBuffer(<Sheet st={st} brand={false} title={r.p.name} sub={`Angebot ${o.number}, ${range(r.p.startsOn, r.p.endsOn, true)}${r.p.venue ? `, ${r.p.venue}` : ""}`}>
    {r.c ? <Text style={{ marginBottom: 12 }}>{[r.c.name, r.c.person, r.c.address].filter(Boolean).join("\n")}</Text> : null}<Text style={{ marginBottom: 12 }}>{o.intro}</Text>
    {rows.length ? <Table cols={[{ t: "Bereich", w: 90 }, { t: "Technik", w: 290 }, { t: flat || o.detail !== "einzeln" ? "" : "Pro Tag", w: 118, right: true }]} rows={rows.map((l) => [<Tape key="t" c={l.category} t={l.category} />, `${l.qty > 1 ? `${l.qty} × ` : ""}${l.title}`, flat ? "" : o.detail === "einzeln" ? eur(l.dayPrice * l.qty) : eur(l.total)])} /> : null}
    {o.detail !== "gesamt" && flat && q.extras.length ? <Text style={{ marginTop: 8 }}>Enthalten: {q.extras.map((e) => e.title).join(", ")}</Text> : null}
    <View style={{ marginTop: 12, borderTopWidth: 1.2, paddingTop: 8 }} wrap={false}>{sums.map(([a, b, bold], i) => <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", fontWeight: bold ? 600 : 400, paddingVertical: 1.5 }}><Text>{a}</Text><Text>{b}</Text></View>)}</View>
    <Text style={{ marginTop: 16 }}>Gültig bis {dLong(o.validUntil)}. {st.offerFooter}</Text>
    {o.signedAt ? <View style={{ marginTop: 18 }} wrap={false}><Text style={{ fontWeight: 600 }}>Angenommen am {dLong(o.signedAt)} von {o.signedName}</Text>{img ? <Image src={{ data: img, format: "png" }} style={{ width: 170, marginTop: 4 }} /> : null}</View> : null}
    <Text style={s.h2} break>Mietbedingungen</Text><Text>{st.terms}</Text>
  </Sheet>);
}
export async function packPdf(id: string): Promise<Buffer | null> {
  const d = await projectRows(id), st = await loadSettings(); if (!d) return null;
  const kg = d.rows.reduce((n, x) => n + (x.m.weightG ?? 0) * x.r.qty, 0) / 1000, w = d.rows.reduce((n, x) => n + (x.m.powerW ?? 0) * x.r.qty, 0), l = d.rows.reduce((n, x) => n + (x.m.volumeL ?? 0) * x.r.qty, 0);
  return renderToBuffer(<Sheet st={st} title={`Packliste ${d.p.name}`} sub={`${d.p.number}, ${range(d.p.startsOn, d.p.endsOn, true)}${d.p.venue ? `, ${d.p.venue}` : ""}`}>
    <Table cols={[{ t: "", w: 24 }, { t: "Nummer", w: 70 }, { t: "Gerät", w: 230 }, { t: "Anzahl", w: 50, right: true }, { t: "Lagerort", w: 124 }]} rows={d.rows.map((x) => [<View key="b" style={{ width: 12, height: 12, borderWidth: 1.2, borderRadius: 2, backgroundColor: ["gepackt", "draussen", "zurueck"].includes(x.r.state) ? "#1e1e1f" : "#fff" }} />, <Tape key="t" c={x.m.category} t={x.i.number} />, <View key="n"><Text>{full(x.m)}</Text>{x.i.includes || x.m.includes ? <Text style={[s.muted, { fontSize: 9 }]}>{x.i.includes || x.m.includes}</Text> : null}</View>, x.r.qty, x.l?.name ?? ""])} />
    <Text style={{ marginTop: 14, fontWeight: 600 }}>{d.rows.reduce((n, x) => n + x.r.qty, 0)} Teile{kg ? `, ${kg.toLocaleString("de-DE", { maximumFractionDigits: 1 })} kg` : ""}{l ? `, ${Math.round(l)} Liter` : ""}{w ? `, ${w} Watt Anschlussleistung` : ""}</Text>
  </Sheet>);
}
export async function valuePdf(id: string, customs: boolean): Promise<Buffer | null> {
  const d = await projectRows(id), st = await loadSettings(); if (!d) return null; const sum = d.rows.reduce((n, x) => n + (x.m.kind === "menge" ? (x.m.replacementValue ?? 0) * x.r.qty : nw(x.i, x.m)), 0), v = (x: (typeof d.rows)[0]) => (x.m.kind === "menge" ? (x.m.replacementValue ?? 0) * x.r.qty : nw(x.i, x.m));
  return renderToBuffer(<Sheet st={st} title={customs ? "Zollliste" : "Wertliste für die Versicherung"} sub={`${d.p.name}, ${range(d.p.startsOn, d.p.endsOn, true)}${d.p.venue ? `, ${d.p.venue}` : ""}`}>
    <Table cols={customs ? [{ t: "Gerät", w: 168 }, { t: "Seriennummer", w: 90 }, { t: "Anzahl", w: 44, right: true }, { t: "Gewicht", w: 60, right: true }, { t: "Ursprung", w: 62 }, { t: "Wert", w: 74, right: true }] : [{ t: "Nummer", w: 66 }, { t: "Gerät", w: 190 }, { t: "Seriennummer", w: 104 }, { t: "Anzahl", w: 48, right: true }, { t: "Neuwert netto", w: 90, right: true }]}
      rows={d.rows.map((x) => customs ? [full(x.m) + (x.m.customsCode ? `\nWarennummer ${x.m.customsCode}` : ""), x.i.serial ?? "", x.r.qty, x.m.weightG ? `${((x.m.weightG * x.r.qty) / 1000).toLocaleString("de-DE", { maximumFractionDigits: 2 })} kg` : "", x.m.originCountry ?? "", eur(v(x))] : [<Tape key="t" c={x.m.category} t={x.i.number} />, full(x.m), x.i.serial ?? "", x.r.qty, eur(v(x))])} />
    <View style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1.2, paddingTop: 7, fontWeight: 600 }}><Text>Gesamt</Text><Text>{eur(sum)}</Text></View>
  </Sheet>);
}
export async function insurancePdf(): Promise<Buffer> {
  const st = await loadSettings(), rows = (await db.select({ i: items, m: models }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(sql`${items.archivedAt} is null`).orderBy(asc(items.number))).sort((a, b) => catOrder(a.m.category) - catOrder(b.m.category));
  return renderToBuffer(<Sheet st={st} title="Inventarliste für die Versicherung" sub={`Stand ${dLong(today())}`}>
    <Table cols={[{ t: "Nummer", w: 60 }, { t: "Gerät", w: 158 }, { t: "Seriennummer", w: 84 }, { t: "Kauf", w: 60 }, { t: "Neuwert", w: 70, right: true }, { t: "Restwert", w: 66, right: true }]} rows={rows.map(({ i, m }) => [<Tape key="t" c={m.category} t={i.number} />, `${i.quantity > 1 ? `${i.quantity} × ` : ""}${full(m)}`, i.serial ?? "", i.purchaseDate ? dNum(i.purchaseDate) : "", eur(nw(i, m)), i.priceNet != null && i.purchaseDate ? eur(depreciate(i.priceNet, i.purchaseDate, today(), i.depreciation as Method, i.depreciationYears).book) : ""])} />
    <View style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1.2, paddingTop: 7, fontWeight: 600 }}><Text>Neuwert gesamt</Text><Text>{eur(rows.reduce((n, x) => n + nw(x.i, x.m), 0))}</Text></View>
  </Sheet>);
}
/** Diebstahlmappe mit Seriennummern, Fotos und angehängten Kaufbelegen. */
export async function theftPdf(ids: string[]): Promise<Uint8Array> {
  const st = await loadSettings(), rows = await db.select({ i: items, m: models, v: invoices }).from(items).innerJoin(models, eq(models.id, items.modelId)).leftJoin(invoices, eq(invoices.id, items.invoiceId)).where(inArray(items.id, ids)).orderBy(asc(items.number));
  const pics = await Promise.all(rows.map(async ({ m }) => { try { if (!m.image) return null; const f = m.image.startsWith("/api/files/") ? (await db.select().from(files).where(eq(files.id, m.image.split("/").pop()!)))[0] : null; const b = f ? await readStored(f.path) : await import("node:fs/promises").then((x) => x.readFile(path.join(process.cwd(), "public", path.normalize(m.image!).replace(/^(\.\.[/\\])+/, "")))); return await sharp(b).resize(240, 180, { fit: "contain", background: "#fff" }).flatten({ background: "#fff" }).jpeg().toBuffer(); } catch { return null; } }));
  const seen = await db.select({ itemId: reservations.itemId, at: sql<Date>`max(${reservations.changedAt})`, name: sql<string>`(array_agg(${projects.name} order by ${reservations.changedAt} desc))[1]` }).from(reservations).innerJoin(projects, eq(projects.id, reservations.projectId)).where(and(inArray(reservations.itemId, ids), inArray(reservations.state, ["draussen", "zurueck", "gepackt"]))).groupBy(reservations.itemId);
  const line = (a: string, b?: string) => <View style={{ flexDirection: "row", marginTop: 9 }}><Text style={{ width: 120, fontWeight: 600 }}>{a}</Text><Text style={{ flex: 1, borderBottomWidth: b ? 0 : 0.8, borderColor: "#8d8d8a" }}>{b ?? " "}</Text></View>;
  const head = await renderToBuffer(<Sheet st={st} title="Gestohlene Geräte" sub={`${rows.length} ${rows.length === 1 ? "Gerät" : "Geräte"} mit einem Neuwert von ${eur(rows.reduce((n, x) => n + nw(x.i, x.m), 0))} netto`}>
    {line("Eigentümer", [st.owner, st.company, st.address].filter(Boolean).join(", "))}{line("Tatzeit und Ort")}{line("Aktenzeichen")}<View style={{ height: 16 }} />
    <Table cols={[{ t: "Bild", w: 90 }, { t: "Gerät", w: 170 }, { t: "Seriennummer", w: 120 }, { t: "Neuwert netto", w: 118, right: true }]} rows={rows.map(({ i, m }, k) => { const l = seen.find((x) => x.itemId === i.id); return [pics[k] ? <Image key="i" src={{ data: pics[k]!, format: "jpg" }} style={{ width: 76, height: 57 }} /> : "", `${full(m)}\n${i.number}${l ? `\nZuletzt: ${l.name}, ${dNum(l.at)}` : ""}`, i.serial ?? "nicht erfasst", eur(nw(i, m))]; })} />
    <Text style={s.h2}>Im Anhang</Text><Text>{rows.some((x) => x.v?.fileId) ? "Kaufbelege zu den Geräten." : "Zu diesen Geräten sind keine Kaufbelege hinterlegt."}</Text><Text style={{ marginTop: 10 }}>Auf jedem Gerät klebt ein QR-Code mit Inventarnummer. Hinweise können Finder über diesen Code senden.</Text>
  </Sheet>);
  const out = await PDFDocument.load(head), fids = [...new Set(rows.map((x) => x.v?.fileId).filter((x): x is string => !!x))];
  for (const f of fids.length ? await db.select().from(files).where(inArray(files.id, fids)) : []) try {
    const b = await readStored(f.path);
    if (f.mime === "application/pdf") { const d = await PDFDocument.load(b, { ignoreEncryption: true }); (await out.copyPages(d, d.getPageIndices())).forEach((p) => out.addPage(p)); }
    else if (/jpeg|png|webp/.test(f.mime)) { const im = await out.embedJpg(await sharp(b).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg().toBuffer()), k = Math.min(500 / im.width, 740 / im.height), p = out.addPage([595, 842]); p.drawImage(im, { x: 48, y: 794 - im.height * k, width: im.width * k, height: im.height * k }); }
  } catch { /* Beleg nicht lesbar: der Rest der Mappe bleibt nutzbar. */ }
  return out.save();
}
export async function handoverPdf(id: string): Promise<Buffer | null> {
  const [h] = await db.select().from(handovers).where(eq(handovers.id, id)); if (!h) return null; const d = await projectRows(h.projectId), st = await loadSettings(); if (!d) return null;
  const [sig] = h.signatureFileId ? await db.select().from(files).where(eq(files.id, h.signatureFileId)) : [], img = sig ? await readStored(sig.path).catch(() => null) : null, back = h.direction === "rueckgabe";
  return renderToBuffer(<Sheet st={st} title={back ? "Rückgabeprotokoll" : "Übergabeprotokoll"} sub={`${d.p.name}, ${range(d.p.startsOn, d.p.endsOn, true)}${d.c ? `, ${d.c.name}` : ""}`}>
    <Table cols={[{ t: "Nummer", w: 70 }, { t: "Gerät", w: 220 }, { t: "Anzahl", w: 60, right: true }, { t: "Zustand", w: 60 }, { t: "Stand", w: 88 }]} rows={d.rows.map((x) => [<Tape key="t" c={x.m.category} t={x.i.number} />, full(x.m), x.r.qty, x.i.condition, x.r.state === "zurueck" ? "zurück" : x.r.state === "draussen" ? "ausgegeben" : "nicht dabei"])} />
    {h.note ? <><Text style={s.h2}>Bemerkung</Text><Text>{h.note}</Text></> : null}<View style={{ marginTop: 22 }} wrap={false}>{img ? <Image src={{ data: img, format: "png" }} style={{ width: 190 }} /> : null}<Text style={{ borderTopWidth: 0.8, width: 240, paddingTop: 4 }}>{h.name}, {dLong(h.at)}</Text></View>
  </Sheet>);
}
