import { NextResponse, type NextRequest } from "next/server";
/** Kurze Adresse aus dem QR-Code (/7K4QX) auf die Geräteseite legen. Zugriffsrechte prüft jede Seite selbst. */
export function proxy(req: NextRequest) {
  const m = req.nextUrl.pathname.match(/^\/([2-9A-HJKMNP-Z]{5})$/);
  if (m) { const u = req.nextUrl.clone(); u.pathname = `/g/${m[1]}`; return NextResponse.rewrite(u); }
  return NextResponse.next();
}
export const config = { matcher: "/:code([2-9A-HJKMNP-Z]{5})" };
