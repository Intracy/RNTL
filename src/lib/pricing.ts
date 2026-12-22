import type { OfferSnapshot } from "@/db/schema";
import { catOrder } from "./domain";
import { daysBetween } from "./format";

/** Mietfaktor je Dauer: Index 0 ist ein Tag. Danach kommt je weiterem Tag der letzte Wert dazu. */
export type Scale = { factors: number[]; extra: number };
export const DEFAULT_SCALE: Scale = { factors: [1, 1.8, 2.5, 3, 3.5, 4, 4], extra: 0.4 };
export const rentalDays = (a: string, b: string) => Math.max(1, daysBetween(a, b) + 1);
export function factorFor(days: number, s: Scale = DEFAULT_SCALE): number {
  const n = s.factors.length;
  return days <= n ? s.factors[days - 1] : Math.round((s.factors[n - 1] + (days - n) * s.extra) * 100) / 100;
}
export type PriceLine = { category: string; title: string; qty: number; dayPrice: number; weekPrice?: number | null; deposit?: number | null };
export type PriceExtra = { title: string; qty: number; unit: string; price: number };
export type PriceOptions = { startsOn: string; endsOn: string; vatRate: number; scale?: Scale; discountPct?: number; depositPct?: number; categoryPrices?: Record<string, number>; flatNet?: number | null };

/** Rechnet eine Packliste in Angebotsbeträge um. Alle Beträge in Cent, netto bis auf „gross“. */
export function priceOffer(lines: PriceLine[], extras: PriceExtra[], o: PriceOptions): OfferSnapshot {
  const days = rentalDays(o.startsOn, o.endsOn), factor = factorFor(days, o.scale), cat = o.categoryPrices ?? {};
  const out = [...lines].sort((a, b) => catOrder(a.category) - catOrder(b.category)).map((l) => {
    const week = l.weekPrice && days >= 5 && days <= 7 ? l.weekPrice : null;
    return { category: l.category, title: l.title, qty: l.qty, dayPrice: l.dayPrice, total: Math.round((week ?? l.dayPrice * factor) * l.qty) };
  });
  const seen = new Set<string>();
  let gear = 0;
  for (const l of out) {
    if (cat[l.category] == null) gear += l.total;
    else if (!seen.has(l.category)) { gear += cat[l.category]; seen.add(l.category); }
  }
  const ex = extras.map((e) => ({ title: e.title, qty: e.qty, unit: e.unit, price: e.price, total: Math.round(e.price * e.qty) }));
  const services = ex.reduce((n, e) => n + e.total, 0), discountPct = o.discountPct ?? 0;
  const discount = Math.round((gear * discountPct) / 100);
  const net = o.flatNet ?? gear - discount + services, vat = Math.round((net * o.vatRate) / 100);
  const deposit = Math.round((lines.reduce((n, l) => n + (l.deposit ?? 0) * l.qty, 0) * (o.depositPct ?? 100)) / 100);
  return { days, factor, vatRate: o.vatRate, lines: out, extras: ex, gear, services, discount, discountPct, net, vat, gross: net + vat, deposit };
}
