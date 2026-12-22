import { addMonths } from "./format";

export type Method = "auto" | "linear" | "degressiv" | "gwg" | "sammel" | "keine";
export const METHOD_LABEL: Record<Method, string> = {
  auto: "Automatisch", linear: "Linear", degressiv: "Degressiv, bis 30 %", gwg: "Sofortabzug (GWG)", sammel: "Sammelposten, 5 Jahre", keine: "Keine Abschreibung",
};
export type Depreciation = { method: Exclude<Method, "auto">; book: number; pct: number; monthly: number; until: string | null; done: boolean; yearly: { year: number; amount: number; rest: number }[] };

/** Welche Methode „Automatisch“ bedeutet: bis 800 € netto Sofortabzug, darüber linear. */
export const autoMethod = (net: number): Depreciation["method"] => (net <= 80000 ? "gwg" : "linear");
export const degressiveAllowed = (purchased: string) => purchased >= "2025-07-01" && purchased <= "2027-12-31";

/**
 * Restbuchwert zum Stichtag. Linear wird monatsgenau gerechnet, der Kaufmonat zählt mit.
 * Orientierungswert, maßgeblich bleibt das Anlagenverzeichnis.
 */
export function depreciate(net: number, purchased: string, asOf: string, method: Method = "auto", years = 7): Depreciation {
  let m = method === "auto" ? autoMethod(net) : method;
  if (m === "degressiv" && !degressiveAllowed(purchased)) m = "linear";
  const [py, pm] = purchased.split("-").map(Number), [ay, am] = asOf.split("-").map(Number);
  const rest = (book: number, monthly: number, until: string | null, yearly: Depreciation["yearly"]): Depreciation => {
    const b = asOf < purchased ? net : Math.max(0, Math.round(book));
    return { method: m, book: b, pct: net ? Math.round(((net - b) / net) * 100) : 100, monthly: b === 0 ? 0 : Math.round(monthly), until, done: b === 0, yearly };
  };
  if (m === "keine") return { method: m, book: net, pct: 0, monthly: 0, until: null, done: false, yearly: [] };
  if (m === "gwg") return rest(0, 0, `${py}-12`, [{ year: py, amount: net, rest: 0 }]);
  if (m === "sammel") {
    const yearly = Array.from({ length: 5 }, (_, i) => ({ year: py + i, amount: Math.round(net / 5), rest: Math.round(net * (1 - (i + 1) / 5)) }));
    const n = Math.min(5, ay - py + 1);
    return rest(net * (1 - n / 5), net / 60, `${py + 4}-12`, yearly);
  }
  const months = years * 12, until = addMonths(`${py}-${String(pm).padStart(2, "0")}-01`, months - 1).slice(0, 7);
  const elapsed = Math.max(0, Math.min(months, (ay - py) * 12 + am - pm + 1));
  if (m === "linear") {
    const yearly: Depreciation["yearly"] = [];
    for (let y = py, left = months, book = net; left > 0; y++) {
      const k = Math.min(left, y === py ? 13 - pm : 12); left -= k; const next = left ? net - Math.round((net * (months - left)) / months) : 0;
      yearly.push({ year: y, amount: book - next, rest: next }); book = next;
    }
    return rest(net - (net * elapsed) / months, net / months, until, yearly);
  }
  // Degressiv mit Wechsel zur linearen Rate, sobald sie höher ist.
  const rate = Math.min(0.3, 3 / years), yearly: Depreciation["yearly"] = [];
  let book = net, left = months, current = net, currentRate = 0;
  for (let y = py; left > 0; y++) {
    const k = Math.min(left, y === py ? 13 - pm : 12), perMonth = Math.max((book * rate) / 12, book / left);
    if (y === ay) { const kk = Math.max(0, Math.min(k, am - (y === py ? pm : 1) + 1)); current = book - perMonth * kk; currentRate = perMonth; }
    const amount = k === left ? book : perMonth * k;
    book -= amount; left -= k;
    yearly.push({ year: y, amount: Math.round(amount), rest: Math.round(book) });
    if (y < ay) { current = book; currentRate = 0; }
  }
  return rest(current, currentRate, until, yearly);
}

/** Grobe Schätzung des Wiederverkaufswerts aus Alter und Zustand. */
export function estimateMarket(replacement: number, purchased: string | null, asOf: string, condition: string): number {
  const age = purchased ? Math.max(0, (Date.parse(asOf) - Date.parse(purchased)) / 31557600000) : 3;
  const c = { A: 1, B: 0.88, C: 0.7, D: 0.4 }[condition] ?? 0.88;
  return Math.round((replacement * 0.85 * Math.pow(0.88, age) * c) / 1000) * 1000;
}
