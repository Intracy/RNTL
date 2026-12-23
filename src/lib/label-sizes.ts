/** Etikettenrollen für den NIIMBOT M2 (300 dpi). „dots“ ist die aufrechte Zeichenfläche, „mm“ das Maß auf der Rolle. */
export type LabelSize = "40x20" | "42x30" | "24x20" | "50x30";
export type LabelMode = "strich" | "qr";
/** Logo auf den Geräte-Etiketten. Auf den Kabel-Etiketten ist dafür kein Platz. */
export type LabelLogo = "rntl" | "lndnr";
export const LOGOS: [LabelLogo, string][] = [["rntl", "RNTL"], ["lndnr", "LNDNR"]];
export const LABELS: Record<LabelSize, { mm: [number, number]; dots: [number, number]; printH: number; dark: boolean; rotate: boolean; cable: boolean; title: string; use: string; ribbon: string; ribbonInfo: string }> = {
  "40x20": { mm: [40, 20], dots: [472, 236], printH: 236, dark: true, rotate: false, cable: false, title: "40 × 20 mm", use: "Schwarz, für Geräte und Cases", ribbon: "Weißes Farbband einlegen", ribbonInfo: "Schwarze Farbe sieht man auf dieser Rolle nicht." },
  "42x30": { mm: [42, 30], dots: [354, 496], printH: 177, dark: false, rotate: true, cable: true, title: "42 × 30 mm", use: "Wickeletikett, Kabel bis etwa 8 mm", ribbon: "Schwarzes Farbband einlegen", ribbonInfo: "Gedruckt wird nur auf den weißen Teil." },
  "24x20": { mm: [24, 20], dots: [236, 283], printH: 106, dark: false, rotate: true, cable: true, title: "24 × 20 mm", use: "Wickeletikett für dünne Kabel", ribbon: "Schwarzes Farbband einlegen", ribbonInfo: "Gedruckt wird nur auf den weißen Teil." },
  "50x30": { mm: [50, 30], dots: [591, 354], printH: 354, dark: false, rotate: false, cable: false, title: "50 × 30 mm", use: "Weiß, für große Cases", ribbon: "Schwarzes Farbband einlegen", ribbonInfo: "Diese Rolle liegt dem Drucker meist bei." },
};
export const LABEL_SIZES = Object.keys(LABELS) as LabelSize[];
export const isLabelSize = (s: unknown): s is LabelSize => typeof s === "string" && s in LABELS;
