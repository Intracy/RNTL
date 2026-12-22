import { and, eq, isNull } from "drizzle-orm";
import { db, offers } from "@/db";
import { logChange } from "@/lib/log";
import { stripe } from "@/lib/pay";
/** Stripe meldet hier bezahlte Angebote. Die Signatur wird geprüft. */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET, sig = req.headers.get("stripe-signature");
  if (!secret || !process.env.STRIPE_SECRET_KEY || !sig) return new Response("Nicht eingerichtet", { status: 400 });
  let ev; try { ev = stripe().webhooks.constructEvent(await req.text(), sig, secret); } catch { return new Response("Ungültige Signatur", { status: 400 }); }
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    const c = ev.data.object, id = c.metadata?.offerId;
    if (id && c.payment_status === "paid") { const [o] = await db.update(offers).set({ paidAt: new Date() }).where(and(eq(offers.id, id), isNull(offers.paidAt))).returning(); if (o) await logChange(db, null, "angebot", id, "bezahlt", { betrag: c.amount_total }); }
  }
  return new Response("ok");
}
