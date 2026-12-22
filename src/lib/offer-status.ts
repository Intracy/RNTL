import { and, eq } from "drizzle-orm";
import { offers, projects, type Tx } from "../db";

/** Immer zuerst die Produktion sperren, danach das Angebot. */
export async function lockOfferProject(tx: Tx, id: string) {
  const [p] = await tx.select().from(projects).where(eq(projects.id, id)).for("update");
  if (!p || p.status === "abgesagt" || p.status === "fertig") throw new Error("Diese Produktion ist nicht mehr offen.");
  return p;
}

export async function withdrawOffers(tx: Tx, projectId: string) {
  await tx.update(offers).set({ status: "storniert" })
    .where(and(eq(offers.projectId, projectId), eq(offers.status, "gesendet")));
}
