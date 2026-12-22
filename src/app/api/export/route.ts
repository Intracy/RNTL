import { asc } from "drizzle-orm";
import { contacts, db, locations } from "@/db";
import { download, json, route } from "@/lib/api";
import { loadItems } from "@/lib/availability";
import { toCsv } from "@/lib/csv";
import { depreciate, type Method } from "@/lib/depreciation";
import { today } from "@/lib/format";
import { can, need } from "@/lib/session";
const e = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
export const GET = route(async (req) => {
  const q = new URL(req.url).searchParams, what = q.get("was") ?? "inventar";
  if (what === "kontakte") { await need("kontakte"); return download(toCsv(["Art", "Name", "Ansprechpartner", "E-Mail", "Telefon", "Adresse", "Nachlass %"], (await db.select().from(contacts).orderBy(asc(contacts.name))).map((c) => [c.type, c.name, c.person, c.email, c.phone, c.address, c.discountPct])), "text/csv; charset=utf-8", "Kontakte.csv", false); }
  if (what !== "inventar") return json({ fehler: "Nicht gefunden" }, 404);
  const me = await need("inventar.sehen"), v = can(me, "werte"), ids = q.get("ids")?.split(",").filter((i) => /^[0-9a-f-]{36}$/.test(i)), loc = new Map((await db.select().from(locations)).map((l) => [l.id, l.name]));
  const rows = await loadItems(db, ids?.length ? { ids } : {});
  return download(toCsv(["Inventarnummer", "Hersteller", "Modell", "Kategorie", "Menge", "Seriennummer", "Status", "Lagerort", "Zustand", "Firmware", ...(v ? ["Händler", "Kaufdatum", "Kaufpreis netto", "Restwert"] : []), "Notizen"], rows.map(({ item: i, model: m, state }) => [i.number, m.manufacturer, m.name, m.category, i.quantity, i.serial, state.status, i.locationId ? loc.get(i.locationId) : "", i.condition, i.firmwareInstalled, ...(v ? [i.dealer, i.purchaseDate, e(i.priceNet), i.priceNet != null && i.purchaseDate ? e(depreciate(i.priceNet, i.purchaseDate, today(), i.depreciation as Method, i.depreciationYears).book) : ""] : []), i.notes])), "text/csv; charset=utf-8", "Inventar.csv", false);
});
