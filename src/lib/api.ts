import { Denied } from "./session";
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
/** Umhüllt Schnittstellen: Fehlende Anmeldung wird 401, fehlendes Recht 403, alles andere 500 ohne Einzelheiten. */
export const route = <C,>(fn: (req: Request, ctx: C) => Promise<Response>) => async (req: Request, ctx: C) => {
  try { return await fn(req, ctx); } catch (e) { if (e instanceof Denied) return json({ fehler: e.message }, e.status); console.error(e); return json({ fehler: "Das hat nicht geklappt." }, 500); }
};
export const fileName = (s: string) => s.normalize("NFC").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 120) || "Datei";
export const download = (body: Uint8Array | string, mime: string, name: string, inline = true) => new Response(body as BodyInit, { headers: { "Content-Type": mime, "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(fileName(name))}`, "Cache-Control": "private, no-store" } });
