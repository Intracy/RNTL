/** Liest CSV mit Semikolon, Komma oder Tabulator, mit Anführungszeichen und Zeilenumbrüchen in Feldern. */
export function parseCsv(input: string): Record<string, string>[] {
  const t = input.replace(/^\ufeff/, ""), head = t.split(/\r?\n/, 1)[0] ?? "", sep = [";", "\t", ","].map((s) => [s, head.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [[]]; let cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { rows.at(-1)!.push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1)!.push(cell.replace(/\r$/, "")); cell = ""; rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell.replace(/\r$/, ""));
  const [h, ...body] = rows; const keys = h.map((k) => k.trim().toLowerCase());
  return body.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ""])));
}
/** Excel-freundlich: Semikolon, BOM und Schutz vor Formeln in Zellen. */
export function toCsv(head: string[], rows: (string | number | null | undefined)[][]): string {
  const c = (v: string | number | null | undefined) => { let s = v == null ? "" : String(v); if (typeof v === "string" && /^[=+\-@\t]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "\ufeff" + [head, ...rows].map((r) => r.map(c).join(";")).join("\r\n") + "\r\n";
}
