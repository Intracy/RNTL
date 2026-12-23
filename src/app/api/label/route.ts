import { inArray } from "drizzle-orm";
import { db, items } from "@/db";
import { download, json, route } from "@/lib/api";
import { loadItems } from "@/lib/availability";
import { labelPng, labelsPdf, labelSvg, qrSvg } from "@/lib/label";
import { isLabelSize } from "@/lib/label-sizes";
import { need } from "@/lib/session";
import { baseUrl, getSettings, qrUrl } from "@/lib/settings";

/** /api/label?ids=…&groesse=40x20&art=qr&logo=rntl|lndnr&format=svg|png|pdf */
export const GET = route(async (req) => {
  await need("inventar.sehen");
  const q = new URL(req.url).searchParams, ids = (q.get("ids") ?? "").split(",").filter((i) => /^[0-9a-f-]{36}$/.test(i)).slice(0, 500), format = q.get("format") ?? "svg";
  const size = q.get("groesse"), mode = q.get("art") === "strich" ? "strich" : "qr", logo = q.get("logo") === "lndnr" ? "lndnr" : "rntl", rows = await loadItems(db, { ids }), base = baseUrl(await getSettings());
  if (!rows.length) return json({ fehler: "Keine Geräte gewählt." }, 400);
  const data = rows.map((r) => ({ number: r.item.number, name: r.model.name, url: qrUrl(r.item.code, base) }));
  if (format === "qr") return download(await qrSvg(data[0].url), "image/svg+xml", `${data[0].number}.svg`);
  if (!isLabelSize(size)) return json({ fehler: "Diese Größe gibt es nicht." }, 400);
  if (format === "svg") return download(labelSvg(size, mode, data[0], logo), "image/svg+xml", `${data[0].number}.svg`);
  await db.update(items).set({ labeledAt: new Date() }).where(inArray(items.id, ids));
  if (format === "png") return download(await labelPng(size, mode, data[0], logo), "image/png", `Etikett ${data[0].number} ${size}.png`, false);
  return download(await labelsPdf(size, mode, data, logo), "application/pdf", `Etiketten ${size}.pdf`);
});
