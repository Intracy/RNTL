const hits = new Map<string, number[]>();
/** Einfache Bremse je Schlüssel im Arbeitsspeicher. Reicht für eine Instanz. */
export function limit(key: string, max: number, ms: number): boolean {
  const now = Date.now(), list = (hits.get(key) ?? []).filter((t) => now - t < ms);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < ms)) hits.delete(k);
  if (list.length >= max) { hits.set(key, list); return false; }
  list.push(now); hits.set(key, list); return true;
}
