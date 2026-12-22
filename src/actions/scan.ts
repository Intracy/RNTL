"use server";
import { db } from "@/db";
import { act, ok } from "@/lib/action";
import { findItem } from "@/lib/availability";
import { can, need } from "@/lib/session";
export const openCode = act(async (fd) => { const me = await need("scan"), hit = await findItem(db, String(fd.get("code") || "")); if (!hit) throw new Error("Diesen Code kennt Standby nicht."); return ok(`${hit.item.number}, ${hit.model.name}`, can(me, "inventar.sehen") ? (hit.model.kind === "case" ? `/inventar/case/${hit.item.id}` : `/inventar?g=${hit.item.id}`) : `/g/${hit.item.code}`); });
