import { and, eq } from "drizzle-orm";
import { crew, db, files, offers } from "@/db";
import { fileName, json, route } from "@/lib/api";
import { readStored } from "@/lib/files";
import { can, need } from "@/lib/session";

export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ fehler: "Nicht gefunden" }, 404);
  const [f] = await db.select().from(files).where(eq(files.id, id));
  if (!f) return json({ fehler: "Nicht gefunden" }, 404);
  if (!f.isPublic) {
    const me = await need();
    let okay = false;
    if (f.kind === "rechnung" || f.entity === "beleg") okay = can(me, "werte");
    else if (f.entity === "angebot") okay = can(me, "angebote") && !!(await db.select({ id: offers.id }).from(offers).where(eq(offers.id, f.entityId!))).length;
    else if (f.entity === "projekt") okay = can(me, "projekte.sehen") || (me.role !== "mietkunde" && !!(await db.select({ id: crew.id }).from(crew).where(and(eq(crew.projectId, f.entityId!), eq(crew.userId, me.id)))).length);
    else okay = can(me, "inventar.sehen");
    if (!okay) return json({ fehler: "Dafür fehlt dir das Recht." }, 403);
  }
  const inline = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.mime);
  return new Response(new Uint8Array(await readStored(f.path)), { headers: { "Content-Type": f.mime, "Content-Length": String(f.size), "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'", "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(fileName(f.name))}`, "Cache-Control": f.isPublic ? "public, max-age=31536000, immutable" : "private, max-age=300" } });
});
