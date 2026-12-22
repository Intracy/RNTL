import { sql } from "drizzle-orm";
/* Teilabfragen mit ausgeschriebenen Tabellennamen, damit sie auch in Abfragen ohne Join eindeutig bleiben. */
const n = (q: string) => sql.raw(`(${q})`).mapWith(Number);
export const partsOf = n(`select coalesce(sum(pl.qty),0)::int from project_lines pl where pl.project_id = projects.id`);
export const bookedOf = n(`select coalesce(sum(r.qty),0)::int from reservations r where r.project_id = projects.id`);
export const outOf = n(`select coalesce(sum(r.qty - r.returned_qty),0)::int from reservations r where r.project_id = projects.id and r.state = 'draussen'`);
export const stockOf = n(`select coalesce(sum(i.quantity),0)::int from items i where i.model_id = models.id and i.archived_at is null`);
export const extraPartsOf = n(`select count(*)::int from model_parts mp where mp.parent_id = models.id`);
export const itemsAt = n(`select count(*)::int from items i where i.location_id = locations.id and i.archived_at is null`);
export const scansOf = n(`select count(*)::int from stocktake_scans ss where ss.stocktake_id = stocktakes.id`);
/** Nur Produktionen, für die jemand eingeteilt ist. */
export const assignedTo = (userId: string) => sql`exists(select 1 from crew cw where cw.project_id = projects.id and cw.user_id = ${userId})`;
