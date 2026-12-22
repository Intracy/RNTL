import type { OfferSnapshot } from "@/db/schema";
export const sevdeskReady = () => !!process.env.SEVDESK_TOKEN;
const API = process.env.SEVDESK_URL || "https://my.sevdesk.de/api/v1";

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!sevdeskReady()) throw new Error("sevdesk ist nicht verbunden. Trage SEVDESK_TOKEN ein.");
  const r = await fetch(API + path, { ...init, signal: AbortSignal.timeout(20_000), headers: { Authorization: process.env.SEVDESK_TOKEN!, "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Standby" } });
  const body = await r.text();
  if (!r.ok) { let m = ""; try { m = JSON.parse(body)?.error?.message ?? ""; } catch { /* keine JSON-Antwort */ } throw new Error(`sevdesk antwortet mit Fehler ${r.status}${m ? `: ${m.slice(0, 200)}` : ""}`); }
  return (JSON.parse(body) as { objects: T }).objects;
}
export const testSevdesk = async () => (await call<{ username?: string; fullname?: string }[]>("/SevUser"))[0]?.fullname ?? "verbunden";

export type Voucher = { id: string; voucherDate: string; description: string | null; supplierName: string | null; sumNet: string; sumGross: string; document: { id: string } | null };
export const listVouchers = (offset = 0) => call<Voucher[]>(`/Voucher?creditDebit=C&limit=100&offset=${offset}&embed=document`);
export async function voucherFile(id: string): Promise<{ name: string; mime: string; data: Buffer } | null> {
  const f = await call<{ filename: string; mimeType?: string; mimetype?: string; content: string } | null>(`/Voucher/${encodeURIComponent(id)}/downloadDocument`).catch(() => null);
  return f?.content ? { name: f.filename, mime: f.mimeType ?? f.mimetype ?? "application/pdf", data: Buffer.from(f.content, "base64") } : null;
}
/** Baut den Rechnungsentwurf (Status 100). Verschickt und gebucht wird immer in sevdesk. */
export function invoiceBody(o: { contactId: string; userId: string; title: string; from: string; to: string; address: string; taxRule: string; snapshot: OfferSnapshot; flat: boolean; date?: string }) {
  const s = o.snapshot, pos = (name: string, quantity: number, cents: number, text = "") => ({ objectName: "InvoicePos", mapAll: true, quantity, price: cents / 100, name, text, unity: { id: 1, objectName: "Unity" }, taxRate: s.vatRate });
  const sum = s.lines.reduce((n, l) => n + l.total, 0);
  const list = o.flat || s.gear !== sum
    ? [pos(o.title, 1, s.net, s.lines.map((l) => `${l.qty} × ${l.title}`).join("\n"))]
    : [...s.lines.map((l) => pos(l.title, l.qty, Math.round(l.total / l.qty), `${s.days} ${s.days === 1 ? "Tag" : "Tage"} Miete`)), ...(s.discount ? [pos(`Nachlass ${s.discountPct} %`, 1, -s.discount)] : []), ...s.extras.map((e) => pos(e.title, e.qty, e.price, e.unit))];
  return {
    invoice: {
      objectName: "Invoice", mapAll: true, invoiceNumber: null, contact: { id: o.contactId, objectName: "Contact" }, contactPerson: { id: o.userId, objectName: "SevUser" },
      invoiceDate: o.date ?? new Date().toISOString().slice(0, 10), deliveryDate: o.from, deliveryDateUntil: o.to, header: `Rechnung ${o.title}`, address: o.address, addressCountry: { id: 1, objectName: "StaticCountry" },
      status: 100, invoiceType: "RE", currency: "EUR", discount: 0, showNet: true, taxRate: 0, taxText: `Umsatzsteuer ${s.vatRate}%`, taxType: "default", taxRule: { id: o.taxRule, objectName: "TaxRule" }, smallSettlement: false,
    },
    invoicePosSave: list.map((p, i) => ({ ...p, positionNumber: i })), invoicePosDelete: null, discountSave: [], discountDelete: null, takeDefaultAddress: true,
  };
}
export async function createInvoiceDraft(o: Omit<Parameters<typeof invoiceBody>[0], "userId">) {
  const [u] = await call<{ id: string }[]>("/SevUser");
  const r = await call<{ invoice: { id: string } }>("/Invoice/Factory/saveInvoice", { method: "POST", body: JSON.stringify(invoiceBody({ ...o, userId: u.id })) });
  return r.invoice.id;
}
export async function createContact(name: string, person: string): Promise<string> {
  const c = await call<{ id: string }>("/Contact", { method: "POST", body: JSON.stringify({ name, name2: person || undefined, category: { id: 3, objectName: "Category" } }) });
  return c.id;
}
const STATES: Record<string, string> = { "50": "Entwurf (wiederkehrend)", "100": "Entwurf", "200": "Offen", "750": "Teilweise bezahlt", "1000": "Bezahlt" };
export const invoiceState = async (id: string) => { const [i] = await call<{ status: string }[]>(`/Invoice/${encodeURIComponent(id)}`); return STATES[i?.status] ?? "Unbekannt"; };
