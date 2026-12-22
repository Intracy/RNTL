import { inflateSync } from "node:zlib";
import { XMLParser } from "fast-xml-parser";
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import type { InvoiceLine } from "@/db/schema";

export type Receipt = { dealer: string; number: string; date: string | null; net: number | null; gross: number | null; lines: InvoiceLine[]; via: "xml" | "ki" };
const arr = <T,>(x: T | T[] | undefined): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const txt = (x: unknown): string => (x == null ? "" : typeof x === "object" ? txt((x as Record<string, unknown>)["#text"]) : String(x)).trim();
const cents = (x: unknown) => { const n = Number(txt(x)); return txt(x) && Number.isFinite(n) ? Math.round(n * 100) : null; };

/** Liest E-Rechnungen: ZUGFeRD/Factur-X (CII) und XRechnung (CII oder UBL). */
export function parseEInvoice(xml: string): Receipt | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let d: any;
  try { d = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, processEntities: false }).parse(xml); } catch { return null; }
  const c = d.CrossIndustryInvoice;
  if (c) {
    const t = c.SupplyChainTradeTransaction, s = t?.ApplicableHeaderTradeSettlement?.SpecifiedTradeSettlementHeaderMonetarySummation, raw = txt(c.ExchangedDocument?.IssueDateTime?.DateTimeString);
    return {
      via: "xml", dealer: txt(t?.ApplicableHeaderTradeAgreement?.SellerTradeParty?.Name), number: txt(c.ExchangedDocument?.ID), date: /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6)}` : null,
      net: cents(s?.TaxBasisTotalAmount), gross: cents(s?.GrandTotalAmount),
      lines: arr(t?.IncludedSupplyChainTradeLineItem).map((l) => ({ title: txt(l.SpecifiedTradeProduct?.Name), qty: Math.max(1, Math.round(Number(txt(l.SpecifiedLineTradeDelivery?.BilledQuantity)) || 1)), net: cents(l.SpecifiedLineTradeSettlement?.SpecifiedTradeSettlementLineMonetarySummation?.LineTotalAmount) ?? 0 })),
    };
  }
  const u = d.Invoice;
  if (u) return {
    via: "xml", dealer: txt(u.AccountingSupplierParty?.Party?.PartyName?.Name) || txt(u.AccountingSupplierParty?.Party?.PartyLegalEntity?.RegistrationName), number: txt(u.ID), date: txt(u.IssueDate).slice(0, 10) || null,
    net: cents(u.LegalMonetaryTotal?.TaxExclusiveAmount), gross: cents(u.LegalMonetaryTotal?.TaxInclusiveAmount),
    lines: arr(u.InvoiceLine).map((l) => ({ title: txt(l.Item?.Name), qty: Math.max(1, Math.round(Number(txt(l.InvoicedQuantity)) || 1)), net: cents(l.LineExtensionAmount) ?? 0 })),
  };
  return null;
}
/** Sucht in einem PDF die eingebettete XML-Datei einer E-Rechnung. */
export async function xmlFromPdf(pdf: Buffer): Promise<string | null> {
  try {
    const doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false });
    for (const [, o] of doc.context.enumerateIndirectObjects()) {
      if (!(o instanceof PDFRawStream) || !/EmbeddedFile/.test(String(o.dict.get(PDFName.of("Type")) ?? "")) && !/xml/i.test(String(o.dict.get(PDFName.of("Subtype")) ?? ""))) continue;
      let s: string;
      try { s = Buffer.from(decodePDFRawStream(o).decode()).toString("utf8"); } catch { try { s = inflateSync(Buffer.from(o.contents)).toString("utf8"); } catch { continue; } }
      if (/CrossIndustryInvoice|<(\w+:)?Invoice[\s>]/.test(s)) return s;
    }
  } catch { /* kein lesbares PDF */ }
  return null;
}
