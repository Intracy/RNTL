"use server";
/** Aktionen ohne Anmeldung: Fundmeldung, Mietanfrage, Angebot annehmen, Crew-Antwort. */
import { headers } from "next/headers";
import { and, eq, gt, ilike, inArray } from "drizzle-orm";
import { contacts, crew, db, foundMessages, items, models, offers, projects } from "@/db";
import { act, ok, read } from "@/lib/action";
import { lockOfferProject } from "@/lib/offer-status";
import { availability, rebook, setLine, syncProject } from "@/lib/availability";
import { storeSignature } from "@/lib/files";
import { dLong, today } from "@/lib/format";
import { emit, logChange, queueMail } from "@/lib/log";
import { yearNumber } from "@/lib/numbers";
import { checkout, payReady } from "@/lib/pay";
import { limit } from "@/lib/rate";
import { getMe } from "@/lib/session";
import { baseUrl, loadSettings } from "@/lib/settings";
import { reqDay, str, txt, uid, z } from "@/lib/zod";

const ip = async () => (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "lokal";
const guard = async (what: string, max: number) => { if (!limit(`${what}:${await ip()}`, max, 3600_000)) throw new Error("Das waren gerade viele Nachrichten. Versuche es in einer Stunde noch einmal."); };

export const reportFound = act(async (fd) => {
  if (fd.get("website")) return ok("Danke, die Nachricht ist da."); await guard("fund", 6);
  const d = read(z.object({ code: z.string().length(5), contact: str("Deine E-Mail-Adresse oder Telefonnummer"), message: str("Deine Nachricht", 2000) }), fd), s = await loadSettings();
  const [r] = await db.select({ id: items.id, number: items.number, name: models.name }).from(items).innerJoin(models, eq(models.id, items.modelId)).where(eq(items.code, d.code)); if (!r) throw new Error("Dieses Gerät gibt es nicht.");
  await db.insert(foundMessages).values({ itemId: r.id, contact: d.contact, message: d.message }); await emit(db, "fund.neu", { nummer: r.number, geraet: r.name }); await queueMail(db, s.email, `Fundmeldung: ${r.name}, ${r.number}`, `Jemand hat ${r.name} (${r.number}) gefunden.\n\n${d.message}\n\nErreichbar unter: ${d.contact}`);
  return ok("Danke, die Nachricht ist beim Besitzer.");
});
export const sendRequest = act(async (fd) => {
  if (fd.get("website")) return ok("Danke.", "/shop/danke"); await guard("anfrage", 8); const s = await loadSettings(), me = await getMe(); if (!s.shopOpen) throw new Error("Der Shop nimmt gerade keine Anfragen an.");
  const d = read(z.object({ startsOn: reqDay("Der Abholtag"), endsOn: reqDay("Der Rückgabetag"), purpose: str("Der Verwendungszweck", 2000), cart: z.string().max(20000), company: txt, person: txt, email: txt, phone: txt }), fd);
  if (d.endsOn < d.startsOn) throw new Error("Die Rückgabe liegt vor der Abholung."); if (d.startsOn < today()) throw new Error("Der Abholtag liegt in der Vergangenheit."); if (fd.get("terms") !== "on") throw new Error("Bitte stimme den Mietbedingungen zu."); if (!me?.contactId && fd.get("business") !== "on") throw new Error("Vermietet wird nur an Unternehmen und Selbstständige.");
  const cart = z.array(z.object({ id: uid, qty: z.number().int().min(1).max(500) })).min(1, "Der Warenkorb ist leer.").max(60).parse(JSON.parse(d.cart || "[]"));
  const number = await db.transaction(async (tx) => {
    let contactId = me?.contactId ?? null;
    if (!contactId) {
      const v = z.object({ company: str("Die Firma"), person: str("Dein Name"), email: z.email("Die E-Mail-Adresse ist nicht lesbar."), phone: z.string().max(60) }).parse(d);
      const [old] = await tx.select().from(contacts).where(and(ilike(contacts.email, v.email.replace(/[%_\\]/g, "\\$&")), ilike(contacts.name, v.company.replace(/[%_\\]/g, "\\$&")))); contactId = old?.id ?? (await tx.insert(contacts).values({ type: "firma", name: v.company, person: v.person, email: v.email, phone: v.phone }).returning())[0].id;
    }
    const [c] = await tx.select().from(contacts).where(eq(contacts.id, contactId));
    const modelIds = [...new Set(cart.map((x) => x.id))];
    const visible = await availability(tx, d.startsOn, d.endsOn, { modelIds, shop: true });
    const allowed = await tx.select().from(models).where(inArray(models.id, modelIds));
    if (allowed.length !== modelIds.length || allowed.some((m) => m.kind === "set" ? !m.shopVisible : !visible.has(m.id))) throw new Error("Ein Gerät im Warenkorb wird nicht mehr vermietet. Lade die Seite neu.");
    const [p] = await tx.insert(projects).values({ number: await yearNumber(tx, "P"), name: `Miete ${c.name}`, contactId, startsOn: d.startsOn, endsOn: d.endsOn, purpose: d.purpose, status: "anfrage", source: "shop", holdUntil: new Date(Date.now() + s.holdHours * 36e5) }).returning();
    for (const l of cart) await setLine(tx, p.id, l.id, l.qty, { withParts: undefined });
    const { reservations, projectLines } = await import("@/db"); const want = (await tx.select().from(projectLines).where(eq(projectLines.projectId, p.id))).reduce((n, l) => n + l.qty, 0), got = (await tx.select().from(reservations).where(eq(reservations.projectId, p.id))).reduce((n, r) => n + r.qty, 0); if (got < want) throw new Error("Ein Gerät ist in deinem Zeitraum gerade vergeben worden. Lade die Seite neu und prüfe deinen Warenkorb.");
    await logChange(tx, null, "projekt", p.id, "anfrage", { von: c.name }); await emit(tx, "anfrage.neu", { projekt: p.number, kunde: c.name, von: d.startsOn, bis: d.endsOn }); await queueMail(tx, s.email, `Neue Mietanfrage von ${c.name}`, `${c.name} möchte vom ${dLong(d.startsOn)} bis ${dLong(d.endsOn)} Technik mieten.\n\nZweck: ${d.purpose}\n\n${baseUrl(s)}/projekte/${p.id}`); await queueMail(tx, c.email, `Deine Anfrage ist da: ${p.number}`, `Guten Tag${c.person ? ` ${c.person}` : ""},\n\ndanke für die Anfrage vom ${dLong(d.startsOn)} bis ${dLong(d.endsOn)}. Die Geräte sind ${s.holdHours} Stunden für dich vorgemerkt. Verbindlich wird die Miete erst mit unserer Zusage.\n\nViele Grüße\n${s.company}`); return p.number;
  });
  return ok(undefined, `/shop/danke?nr=${encodeURIComponent(number)}`);
});
async function openOffer(code: string) { const [r] = await db.select({ o: offers, p: projects, c: contacts }).from(offers).innerJoin(projects, eq(projects.id, offers.projectId)).leftJoin(contacts, eq(contacts.id, projects.contactId)).where(eq(offers.code, code)); if (!r || r.o.status === "entwurf") throw new Error("Dieses Angebot gibt es nicht."); return r; }
export const acceptOffer = act(async (fd) => {
  const r = await openOffer(String(fd.get("code"))), name = str("Dein Name").parse(fd.get("name")), s = await loadSettings(); if (fd.get("terms") !== "on") throw new Error("Bitte stimme den Mietbedingungen zu."); if (r.o.status !== "gesendet") throw new Error("Dieses Angebot ist schon beantwortet oder wurde ersetzt."); if (r.o.validUntil < today()) throw new Error("Dieses Angebot ist abgelaufen. Melde dich gern für ein neues.");
  await db.transaction(async (tx) => {
    const current = await lockOfferProject(tx, r.p.id);
    const f = await storeSignature(tx, String(fd.get("signature") || ""), "angebot", r.o.id), [won] = await tx.update(offers).set({ status: "angenommen", signedAt: new Date(), signedName: name, signatureFileId: f.id }).where(and(eq(offers.id, r.o.id), eq(offers.status, "gesendet"))).returning(); if (!won) throw new Error("Dieses Angebot ist schon beantwortet.");
    if (current.status === "anfrage") { await tx.update(projects).set({ status: "geplant", holdUntil: null }).where(eq(projects.id, r.p.id)); const missing = await rebook(tx, r.p.id); if (missing) throw new Error("Ein Teil der Technik ist inzwischen anderweitig vergeben. Melde dich bitte kurz, dann finden wir Ersatz."); await syncProject(tx, r.p.id, null); }
    await logChange(tx, null, "angebot", r.o.id, "angenommen", { von: name }); await emit(tx, "angebot.angenommen", { angebot: r.o.number, projekt: r.p.number, netto: r.o.snapshot.net / 100 }); await queueMail(tx, s.email, `Angebot ${r.o.number} angenommen`, `${name} hat das Angebot für „${r.p.name}“ angenommen. Die Technik ist fest reserviert.\n\n${baseUrl(s)}/projekte/${r.p.id}`);
  });
  return ok("Angenommen. Vielen Dank!");
});
export const declineOffer = act(async (fd) => { const r = await openOffer(String(fd.get("code"))); await guard("angebot", 12); const reason = str("Deine Nachricht", 2000).parse(fd.get("message")), s = await loadSettings(), no = fd.get("decline") === "true"; if (no && r.o.status !== "gesendet") throw new Error("Dieses Angebot ist schon beantwortet."); if (no) await db.update(offers).set({ status: "abgelehnt", declinedReason: reason }).where(eq(offers.id, r.o.id)); await queueMail(db, s.email, `${no ? "Absage" : "Rückfrage"} zu Angebot ${r.o.number}`, `${r.c?.name ?? "Kunde"} schreibt zu „${r.p.name}“:\n\n${reason}`); return ok(no ? "Schade, danke für die Rückmeldung." : "Deine Frage ist unterwegs."); });
export const payOffer = act(async (fd) => { const r = await openOffer(String(fd.get("code"))), s = await loadSettings(); if (!s.onlinePayment || !payReady()) throw new Error("Online-Zahlung ist gerade nicht möglich."); if (r.o.status !== "angenommen" || r.o.paidAt) throw new Error("Hier ist nichts zu bezahlen."); const c = await checkout({ offerId: r.o.id, title: `${s.company}: ${r.p.name}, Angebot ${r.o.number}`, gross: r.o.snapshot.gross, email: r.c?.email, back: `${baseUrl(s)}/a/${r.o.code}` }); await db.update(offers).set({ stripeSessionId: c.id }).where(eq(offers.id, r.o.id)); return ok(undefined, c.url!); });
export const answerCrew = act(async (fd) => { const yes = fd.get("yes") === "true", [c] = await db.update(crew).set({ state: yes ? "zugesagt" : "abgesagt" }).where(and(eq(crew.token, String(fd.get("token"))), gt(crew.endsOn, "2000-01-01"))).returning(); if (!c) throw new Error("Diese Anfrage gibt es nicht mehr."); const s = await loadSettings(), [p] = await db.select().from(projects).where(eq(projects.id, c.projectId)); await queueMail(db, s.email, `${c.name} hat ${yes ? "zugesagt" : "abgesagt"}: ${p.name}`, `${c.name} hat für „${p.name}“ als ${c.role} ${yes ? "zugesagt" : "abgesagt"}.`); return ok(yes ? "Super, du bist dabei." : "Danke für die Rückmeldung."); });
