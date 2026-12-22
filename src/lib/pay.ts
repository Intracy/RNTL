import Stripe from "stripe";
export const payReady = () => !!process.env.STRIPE_SECRET_KEY;
export const stripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!);
export async function checkout(o: { offerId: string; title: string; gross: number; email?: string; back: string }) {
  return stripe().checkout.sessions.create({
    mode: "payment", customer_email: o.email || undefined, client_reference_id: o.offerId, metadata: { offerId: o.offerId },
    line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: o.gross, product_data: { name: o.title } } }],
    success_url: `${o.back}?bezahlt=1`, cancel_url: o.back,
  });
}
