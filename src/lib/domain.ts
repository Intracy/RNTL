/** Begriffe, Farben und Statusregeln der Standby-Sprache. Diese Datei ist auch im Browser nutzbar. */
export const CATEGORIES = {
  Kamera: { prefix: "K", color: "#7fb2ff" },
  Optik: { prefix: "O", color: "#b4de62" },
  Ton: { prefix: "T", color: "#7fd6a4" },
  Licht: { prefix: "L", color: "#ffae6b" },
  Video: { prefix: "V", color: "#c3a6ff" },
  Strom: { prefix: "S", color: "#f4d35e" },
  Kabel: { prefix: "KB", color: "#4fcfd8" },
  Zubehör: { prefix: "Z", color: "#cfcfcc" },
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_NAMES = Object.keys(CATEGORIES) as Category[];
export const catColor = (c: string) => CATEGORIES[c as Category]?.color ?? "#cfcfcc";
export const catOrder = (c: string) => { const i = CATEGORY_NAMES.indexOf(c as Category); return i < 0 ? 99 : i; };

export const STATUS = ["STANDBY", "ON CUE", "READY", "LIVE", "WRAP", "SERVICE", "OFFLINE"] as const;
export type Status = (typeof STATUS)[number];
export const STATUS_COLOR: Record<Status, string> = {
  STANDBY: "#f5362b", "ON CUE": "#3d9bff", READY: "#ffd02e", LIVE: "#30d158", WRAP: "#b56bff", SERVICE: "#ff8a24", OFFLINE: "",
};
export const STATUS_TEXT: Record<Status, string> = {
  STANDBY: "Einsatzbereit im Lager", "ON CUE": "Für eine Produktion reserviert", READY: "Kommissioniert, abholbereit",
  LIVE: "Ausgegeben, im Einsatz", WRAP: "Zurück, Prüfung offen", SERVICE: "Wartung oder Reparatur", OFFLINE: "Deaktiviert oder ausgemustert",
};

export type ModelKind = "einzel" | "menge" | "case" | "set";
export const KIND_LABEL: Record<ModelKind, string> = { einzel: "Einzelgerät", menge: "Mengenartikel", case: "Case", set: "Set" };
export type ItemBase = "ok" | "wrap" | "service" | "offline";
export type ReservationState = "angefragt" | "reserviert" | "gepackt" | "draussen" | "zurueck";
export const ACTIVE_STATES: ReservationState[] = ["angefragt", "reserviert", "gepackt", "draussen"];
export type ProjectStatus = "anfrage" | "geplant" | "bereit" | "live" | "zurueck" | "fertig" | "abgesagt";
export const PROJECT_LED: Record<ProjectStatus, { led: Status; label: string }> = {
  anfrage: { led: "STANDBY", label: "Anfrage offen" }, geplant: { led: "ON CUE", label: "Reserviert" }, bereit: { led: "READY", label: "Alles gepackt" },
  live: { led: "LIVE", label: "Im Einsatz" }, zurueck: { led: "WRAP", label: "Zurück, Prüfung offen" }, fertig: { led: "OFFLINE", label: "Abgeschlossen" }, abgesagt: { led: "OFFLINE", label: "Abgesagt" },
};
export type ContactType = "firma" | "agentur" | "freelancer" | "lieferant";
export const CONTACT_LABEL: Record<ContactType, string> = { firma: "Firma", agentur: "Agentur", freelancer: "Freelancer", lieferant: "Lieferant" };

export type Booking = { state: ReservationState; startsOn: string; endsOn: string; qty: number; returnedQty: number; projectId: string; projectName: string };
export type ItemState = { status: Status; info: string; next?: Booking; live: number; counts: Partial<Record<Status, number>> };

const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });

/** Leitet den einen sichtbaren Status aus Grundzustand und Reservierungen ab. */
export function itemState(item: { base: ItemBase; baseNote?: string | null; quantity: number; archived?: boolean; bulk: boolean }, bookings: Booking[], today: string): ItemState {
  const open = bookings.filter((b) => ACTIVE_STATES.includes(b.state)).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const sum = (s: ReservationState[]) => open.filter((b) => s.includes(b.state)).reduce((n, b) => n + b.qty - b.returnedQty, 0);
  const live = sum(["draussen"]);
  const out = open.find((b) => b.state === "draussen");
  if (item.archived || item.base === "offline") return { status: "OFFLINE", info: item.baseNote ?? "", live: 0, counts: { OFFLINE: item.quantity } };
  if (item.bulk) {
    const packed = sum(["gepackt"]), rest = Math.max(0, item.quantity - live - packed);
    const counts: ItemState["counts"] = { STANDBY: rest, READY: packed, LIVE: live };
    if (item.base === "service") return { status: "SERVICE", info: item.baseNote ?? "", live, counts };
    const status: Status = rest > 0 ? "STANDBY" : live > 0 ? "LIVE" : "READY";
    return { status, info: live && rest ? `${rest}, dazu ${live} LIVE` : packed && rest ? `${rest}, dazu ${packed} READY` : `${rest} von ${item.quantity}`, next: open[0], live, counts };
  }
  const one = (status: Status, info: string, next?: Booking): ItemState => ({ status, info, next, live, counts: { [status]: 1 } });
  if (out) return one("LIVE", out.endsOn < today ? `überfällig seit ${day(out.endsOn)}` : `zurück am ${day(out.endsOn)}`, out);
  if (item.base === "service") return one("SERVICE", item.baseNote ?? "bis zur Freigabe gesperrt", open[0]);
  if (item.base === "wrap") return one("WRAP", "Prüfung offen", open[0]);
  const n = open[0];
  if (!n) return one("STANDBY", "frei");
  if (n.state === "gepackt") return one("READY", n.projectName, n);
  if (n.state === "reserviert") return one("ON CUE", `ab ${day(n.startsOn)}`, n);
  return one("STANDBY", "angefragt", n);
}

/** Codes ohne verwechselbare Zeichen (kein 0/O, 1/I/L). */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_RE = /^[2-9A-HJKMNP-Z]{5}$/;

/** Macht aus einem Scan (Adresse, Inventarnummer, Strichcode, RFID) einen Suchschlüssel. */
export function parseScan(raw: string): string {
  const t = raw.trim();
  const url = t.match(/^https?:\/\/[^/]+\/(?:g\/)?([^/?#]+)/i);
  return (url ? url[1] : t).toUpperCase().replace(/\s+/g, "");
}
export const normNumber = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, "");

/* ── Kompatibilität ── */
export type CompatLine = { modelId: string; name: string; category: string; mount?: string | null; batteryType?: string | null; qty: number; powerW?: number | null };
export function compatHints(lines: CompatLine[]): string[] {
  const h: string[] = [];
  const cams = lines.filter((l) => l.category === "Kamera"), lens = lines.filter((l) => l.category === "Optik" && l.mount), batt = lines.filter((l) => l.category === "Strom" && l.batteryType);
  const camMounts = new Set(cams.map((c) => c.mount).filter(Boolean)), lensMounts = new Set(lens.map((l) => l.mount));
  for (const l of lens) if (camMounts.size && !camMounts.has(l.mount)) h.push(`${l.name} hat ${l.mount}, keine Kamera auf der Liste passt dazu.`);
  for (const c of cams) if (c.mount && !lensMounts.has(c.mount)) h.push(`Für ${c.name} fehlt ein Objektiv mit ${c.mount}.`);
  const have = new Set(batt.map((b) => b.batteryType));
  for (const l of lines) if (l.category !== "Strom" && l.batteryType && !have.has(l.batteryType)) h.push(`${l.name} braucht ${l.batteryType}, der Akku fehlt.`);
  if (cams.length && !lines.some((l) => l.category === "Ton")) h.push("Noch kein Ton auf der Liste.");
  if (lines.some((l) => l.category === "Video") && !lines.some((l) => l.category === "Kabel")) h.push("Bildtechnik ohne Kabel auf der Liste.");
  return h;
}
