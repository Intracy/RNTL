export const RIGHTS = {
  "inventar.sehen": "Inventar ansehen",
  "inventar.bearbeiten": "Geräte anlegen und ändern",
  "scan": "Scannen, packen, ausgeben, zurücknehmen",
  "projekte.sehen": "Alle Projekte ansehen",
  "projekte.bearbeiten": "Projekte und Packlisten bearbeiten",
  "angebote": "Mietpreise sehen, Angebote schreiben",
  "care": "Wartung, Prüfungen und Schäden",
  "kontakte": "Kunden und Mietanfragen",
  "crew": "Crew, Fahrzeuge und Zeiten planen",
  "werte": "Kaufpreise, Belege und Restwerte sehen",
  "insights": "Auswertungen sehen",
  "einstellungen": "Einstellungen und Schnittstellen",
  "benutzer": "Benutzer und Rollen verwalten",
} as const;
export type Right = keyof typeof RIGHTS;
export const RIGHT_KEYS = Object.keys(RIGHTS) as Right[];

export const ROLES = {
  admin: { label: "Admin", info: "Darf alles, auch Benutzer anlegen", rights: RIGHT_KEYS },
  disposition: { label: "Disposition", info: "Plant Projekte, schreibt Angebote, betreut Kunden", rights: ["inventar.sehen", "inventar.bearbeiten", "scan", "projekte.sehen", "projekte.bearbeiten", "angebote", "care", "kontakte", "crew"] },
  lager: { label: "Lager und Werkstatt", info: "Packt, gibt aus, prüft und repariert", rights: ["inventar.sehen", "inventar.bearbeiten", "scan", "projekte.sehen", "care"] },
  crew: { label: "Crew", info: "Sieht eigene Produktionen und scannt mit", rights: ["scan"] },
  mietkunde: { label: "Mietkunde", info: "Mietet im Shop zu eigenen Preisen", rights: [] },
} as const satisfies Record<string, { label: string; info: string; rights: readonly Right[] }>;
export type Role = keyof typeof ROLES;
export const ROLE_KEYS = Object.keys(ROLES) as Role[];
export const isRole = (r: unknown): r is Role => typeof r === "string" && r in ROLES;

export function can(u: { role: string; extraRights?: string[] | null; active?: boolean | null } | null | undefined, right: Right): boolean {
  if (!u || u.active === false || !isRole(u.role)) return false;
  return (ROLES[u.role].rights as readonly Right[]).includes(right) || (u.role !== "mietkunde" && (u.extraRights ?? []).includes(right));
}
