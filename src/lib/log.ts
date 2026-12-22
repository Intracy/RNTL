import { and, eq } from "drizzle-orm";
import { audit, db, outbox, webhookQueue, webhooks, type Q } from "@/db";

type Who = { id: string; name: string } | null;
/** Änderungsprotokoll: wer hat wann was geändert. */
export const logChange = (q: Q, who: Who, entity: string, entityId: string, action: string, detail?: Record<string, unknown>) =>
  q.insert(audit).values({ userId: who?.id, userName: who?.name ?? "System", entity, entityId, action, detail });

export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const d: Record<string, [unknown, unknown]> = {};
  for (const k of Object.keys(after)) { const a = before[k] ?? null, b = after[k] ?? null; if (JSON.stringify(a) !== JSON.stringify(b)) d[k] = [a, b]; }
  return d;
}
/** E-Mails gehen in den Postausgang, der Hintergrunddienst verschickt sie. */
export const queueMail = (q: Q, to: string, subject: string, body: string) => (to ? q.insert(outbox).values({ to, subject, body }) : Promise.resolve());

export const EVENTS = { "geraet.neu": "Gerät angelegt", "projekt.status": "Projektstatus geändert", "anfrage.neu": "Neue Mietanfrage", "angebot.angenommen": "Angebot angenommen", "schaden.neu": "Schaden gemeldet", "fund.neu": "Fundmeldung" } as const;
export type EventName = keyof typeof EVENTS;
export async function emit(q: Q, event: EventName, payload: Record<string, unknown>) {
  const hooks = await q.select().from(webhooks).where(and(eq(webhooks.active, true)));
  for (const h of hooks) if (h.events.includes(event)) await q.insert(webhookQueue).values({ webhookId: h.id, event, payload });
}
export { db };
