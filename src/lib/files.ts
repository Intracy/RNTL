import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, files, type Q } from "@/db";

const ROOT = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || "./data", "files");
const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf", "text/xml": "xml", "application/xml": "xml", "text/plain": "txt", "text/csv": "csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
export const MAX_BYTES = 25 * 1024 * 1024;
export class UploadError extends Error {}

/** Prüft die ersten Bytes, damit niemand eine Webseite als Bild hochlädt. */
function sniff(b: Buffer, mime: string) {
  const h = b.subarray(0, 12).toString("latin1");
  if (mime === "image/jpeg") return h.startsWith("\xff\xd8\xff");
  if (mime === "image/png") return h.startsWith("\x89PNG");
  if (mime === "image/webp") return h.startsWith("RIFF") && h.slice(8) === "WEBP";
  if (mime === "application/pdf") return h.startsWith("%PDF");
  return true;
}
export async function storeBuffer(q: Q, b: Buffer, o: { name: string; mime: string; entity: string; entityId?: string | null; kind?: string; isPublic?: boolean }) {
  const ext = ALLOWED[o.mime];
  if (!ext) throw new UploadError(`Der Dateityp ${o.mime || "unbekannt"} wird nicht unterstützt. Möglich sind Bilder, PDF, XML, CSV, Word und Excel.`);
  if (b.length > MAX_BYTES) throw new UploadError("Die Datei ist größer als 25 MB.");
  if (!sniff(b, o.mime)) throw new UploadError("Der Inhalt passt nicht zum Dateityp.");
  const month = new Date().toISOString().slice(0, 7), rel = `${month}/${randomUUID()}.${ext}`;
  await mkdir(/* turbopackIgnore: true */ `${ROOT}/${month}`, { recursive: true });
  await writeFile(/* turbopackIgnore: true */ `${ROOT}/${rel}`, b);
  const [f] = await q.insert(files).values({ name: o.name.slice(0, 200), mime: o.mime, size: b.length, path: rel, entity: o.entity, entityId: o.entityId ?? null, kind: o.kind ?? "dokument", isPublic: o.isPublic ?? false }).returning();
  return f;
}
export const storeFile = async (q: Q, f: File, o: { entity: string; entityId?: string | null; kind?: string; isPublic?: boolean }) =>
  storeBuffer(q, Buffer.from(await f.arrayBuffer()), { name: f.name, mime: f.type === "text/xml" ? "application/xml" : f.type, ...o });
/** Unterschrift aus dem Zeichenfeld (PNG als data-Adresse). */
export async function storeSignature(q: Q, dataUrl: string, entity: string, entityId: string) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || m[1].length > 700_000) throw new UploadError("Die Unterschrift fehlt.");
  return storeBuffer(q, Buffer.from(m[1], "base64"), { name: "Unterschrift.png", mime: "image/png", entity, entityId, kind: "unterschrift" });
}
export const readStored = (rel: string) => { const p = path.resolve(/* turbopackIgnore: true */ ROOT, rel); if (!p.startsWith(ROOT + path.sep)) throw new Error("Ungültiger Pfad"); return readFile(p); };
export async function removeFile(id: string) {
  const [f] = await db.delete(files).where(eq(files.id, id)).returning();
  if (f) await unlink(/* turbopackIgnore: true */ `${ROOT}/${f.path}`).catch(() => {});
}
export const isUpload = (f: unknown): f is File => f instanceof File && f.size > 0;
