import type { ZodType } from "zod";
export type Result = { ok: true; message?: string; to?: string; data?: unknown } | { ok: false; error: string };
export const ok = (message?: string, to?: string, data?: unknown): Result => ({ ok: true, message, to, data });

/** Umhüllt Server-Aktionen: verständliche Meldung statt Fehlerseite, Einzelheiten nur im Protokoll. */
export function act(fn: (fd: FormData) => Promise<Result | void>) {
  return async (_prev: Result | null, fd: FormData): Promise<Result> => {
    try { return (await fn(fd)) ?? { ok: true }; } catch (e) {
      const x = e as { digest?: string; code?: string; cause?: { code?: string; constraint?: string }; constraint?: string; name?: string; message?: string; issues?: { path: PropertyKey[]; message: string }[] };
      if (x.digest?.startsWith("NEXT_")) throw e;
      if (x.issues) return { ok: false, error: x.issues.map((i) => i.message).filter((m, i, a) => a.indexOf(m) === i).join(" ") };
      const code = x.code ?? x.cause?.code;
      if (code === "23P01") return { ok: false, error: "Dieses Gerät ist im Zeitraum gerade vergeben worden. Lade die Seite neu und wähle ein anderes." };
      if (code === "23505") return { ok: false, error: "Diesen Eintrag gibt es schon. Die Nummer oder E-Mail-Adresse ist bereits vergeben." };
      if (code === "23503") return { ok: false, error: "Das geht nicht, weil noch andere Einträge daran hängen." };
      if (code === "23514") return { ok: false, error: "Das Enddatum liegt vor dem Startdatum." };
      if (code || !x.message || e instanceof TypeError || e instanceof RangeError) { console.error(e); return { ok: false, error: "Das hat nicht geklappt. Versuche es noch einmal." }; }
      return { ok: false, error: x.message };
    }
  };
}
export const read = <T>(schema: ZodType<T>, fd: FormData): T => schema.parse(Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith("$"))));
