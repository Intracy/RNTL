import { readFileSync } from "node:fs";
import path from "node:path";
import opentype from "opentype.js";
import QRCode from "qrcode";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { LNDNR, WORD } from "./brand";
import { LABELS, type LabelLogo, type LabelSize, type LabelMode } from "./label-sizes";

/* Alles liegt auf dem 300-dpi-Raster des Druckers: 1 mm = 11,811 Punkte. */
const DPMM = 300 / 25.4;
type Font = ReturnType<typeof opentype.parse>;
const fonts: Record<number, Font> = {};
function font(w: 600 | 700): Font {
  if (!fonts[w]) { const b = readFileSync(path.join(process.cwd(), "node_modules/@fontsource/space-grotesk/files", `space-grotesk-latin-${w}-normal.woff`)); fonts[w] = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }
  return fonts[w];
}
function text(t: string, x: number, y: number, size: number, w: 600 | 700, max?: number, right = false) {
  const f = font(w); let s = size; const width = f.getAdvanceWidth(t, s);
  if (max && width > max) s = (s * max) / width;
  return f.getPath(t, right ? x - f.getAdvanceWidth(t, s) : x, y, s).toPathData(1);
}
function qr(content: string, x: number, y: number, dots: number, max: number, level: "L" | "M" | "Q") {
  const m = QRCode.create(content, { errorCorrectionLevel: level }).modules, n = m.size;
  const d = Math.max(1, Math.min(dots, Math.floor(max / (n + 8)))), pad = Math.floor((max - (n + 8) * d) / 2);
  let p = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m.get(r, c)) p += `M${x + pad + (c + 4) * d} ${y + pad + (r + 4) * d}h${d}v${d}h-${d}z`;
  return { path: p, dots: d, modules: n, mm: (n * d) / DPMM };
}
const T = "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(" ");
/** Code 128 B als Folge aus Strich (1) und Lücke (0). */
export function code128(s: string): number[] {
  const v = [104, ...[...s].map((c) => c.charCodeAt(0) - 32)];
  v.push(v.reduce((n, x, i) => n + x * Math.max(1, i), 0) % 103, 106);
  return v.flatMap((x) => [...T[x]].flatMap((d, i) => Array<number>(Number(d)).fill(i % 2 ? 0 : 1)));
}
function bars(s: string, x: number, y: number, h: number, max: number, dots: number) {
  const m = code128(s), d = Math.max(1, Math.min(dots, Math.floor(max / (m.length + 20)))), off = x + Math.floor((max - m.length * d) / 2);
  return m.map((b, i) => (b ? `M${off + i * d} ${y}h${d}v${h}h-${d}z` : "")).join("");
}
/** Wortmarke, einfarbig in der Farbe des Farbbands. „h“ ist die Höhe der Buchstaben, „max“ die Breite, in die sie passen muss. */
function word(logo: LabelLogo, x: number, y: number, h: number, max: number, ink: string) {
  const W = logo === "lndnr" ? LNDNR : WORD, k = Math.min(h / 160, max / W.w);
  return `<g transform="translate(${x} ${y + h - k * 160}) scale(${k})" fill="${ink}"><path d="${W.path}"/><circle cx="${W.dot[0]}" cy="${W.dot[1]}" r="${W.dot[2]}"/></g>`;
}

export type LabelData = { number: string; name: string; url: string };
/** Zeichnet nur den bedruckten Bereich. „ink“ ist die Farbe des Farbbands, „bg“ die des Etiketts. */
function draw(size: LabelSize, mode: LabelMode, logo: LabelLogo, d: LabelData, ink: string, bg: string): string {
  const p = (s: string, c = ink) => `<path d="${s}" fill="${c}"/>`, bar = d.number.replace(/[^0-9A-Za-z]/g, "");
  if (size === "40x20" || size === "50x30") {
    const big = size === "50x30", box = big ? 318 : 198, m = 18, tx = m + box + 22, w = LABELS[size].dots[0] - tx - 14, dark = LABELS[size].dark;
    const q = qr(d.url, m, m, big ? 10 : 6, box, "Q");
    return `${dark ? `<rect x="${m}" y="${m}" width="${box}" height="${box}" fill="${ink}"/>` : ""}${p(q.path, dark ? bg : ink)}${p(text(d.number, tx, big ? 122 : 96, big ? 140 : 112, 700, w))}${p(text(d.name, tx + 1, big ? 184 : 144, big ? 54 : 42, 600, w))}${word(logo, tx, big ? 288 : 182, big ? 42 : 34, w, ink)}`;
  }
  if (size === "42x30") return mode === "qr"
    ? p(qr(d.url, 8, 14, 5, 149, "L").path + text(d.number, 166, 80, 72, 700, 176) + text(d.name, 167, 124, 42, 600, 174))
    : p(text(d.number, 14, 64, 76, 700, 188) + text(d.name, 340, 64, 40, 600, 134, true) + bars(bar, 0, 80, 76, 354, 3));
  return mode === "qr"
    ? p(qr(d.url, 5, 7, 3, 92, "L").path + text(d.number, 102, 54, 52, 700, 126) + text(d.name, 103, 84, 29, 600, 124))
    : p(text(d.number, 10, 40, 48, 700, 120) + text(d.name, 226, 40, 26, 600, 92, true) + bars(bar, 0, 51, 47, 236, 2));
}
/** Vorschau wie auf der Rolle, mit gestricheltem durchsichtigem Teil. */
export function labelSvg(size: LabelSize, mode: LabelMode, d: LabelData, logo: LabelLogo = "rntl"): string {
  const L = LABELS[size], [w, H] = L.dots, h = L.printH;
  const paper = L.dark ? `<rect width="${w}" height="${H}" rx="18" fill="#0e0e10"/>` : h === H ? `<rect width="${w}" height="${H}" rx="18" fill="#fff"/>`
    : `<rect x="1.5" y="1.5" width="${w - 3}" height="${H - 3}" rx="16" fill="#ffffff" fill-opacity=".34" stroke="#8d8d8a" stroke-width="3" stroke-dasharray="12 8"/><path d="M16 0H${w - 16}A16 16 0 0 1 ${w} 16V${h}H0V16A16 16 0 0 1 16 0z" fill="#fff"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}">${paper}${L.dark ? draw(size, mode, logo, d, "#f4f2ee", "#0e0e10") : draw(size, mode, logo, d, "#0e0e10", "#fff")}</svg>`;
}
/** Druckdatei: schwarze Punkte sind die Stellen, an denen Farbband aufgetragen wird. */
export async function labelPng(size: LabelSize, mode: LabelMode, d: LabelData, logo: LabelLogo = "rntl"): Promise<Buffer> {
  const L = LABELS[size], [w, H] = L.dots;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}"><rect width="${w}" height="${H}" fill="#fff"/>${draw(size, mode, logo, d, "#000", "#fff")}</svg>`;
  return sharp(Buffer.from(svg)).flatten({ background: "#fff" }).rotate(L.rotate ? 270 : 0).grayscale().threshold(128).withMetadata({ density: 300 }).png({ palette: true, colours: 2 }).toBuffer();
}
/** Ein PDF mit einer Seite je Etikett in Originalgröße. */
export async function labelsPdf(size: LabelSize, mode: LabelMode, all: LabelData[], logo: LabelLogo = "rntl"): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(), L = LABELS[size], pt = 72 / 25.4, [w, h] = [L.mm[0] * pt, L.mm[1] * pt];
  for (const d of all) pdf.addPage([w, h]).drawImage(await pdf.embedPng(await labelPng(size, mode, d, logo)), { x: 0, y: 0, width: w, height: h });
  return pdf.save();
}
export async function qrSvg(content: string) {
  const m = QRCode.create(content, { errorCorrectionLevel: "M" }).modules, n = m.size; let p = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m.get(r, c)) p += `M${c + 2} ${r + 2}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${p}" fill="#0e0e10"/></svg>`;
}
