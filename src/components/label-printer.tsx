"use client";
import { useEffect, useMemo, useState } from "react";
import { markLabeled } from "@/actions/inventory";
import { LABELS, LABEL_SIZES, LOGOS, type LabelLogo, type LabelMode, type LabelSize } from "@/lib/label-sizes";
import { Act } from "./client";
type Row = { id: string; number: string; name: string; cable: boolean; big: boolean };
const NOTE: Record<string, string> = {
  "40x20": "Das helle Feld wird mitgedruckt. So bleibt der QR-Code dunkel auf hell, wie Handykameras ihn erwarten.", "50x30": "Die große weiße Rolle ist aus zwei Metern noch lesbar.",
  strich: "Der Strichcode läuft längs und bleibt gerade, auch wenn das Etikett rund ums Kabel liegt. Ihn liest der Scanner in RNTL.", qr: "Für Kabelkisten, Trommeln und Steckergehäuse. Auf einem runden Kabel krümmt sich der QR-Code zu stark.",
};
const KEY = "rntl-etikett-logo";
export function LabelPrinter({ rows }: { rows: Row[] }) {
  const [own, setOwn] = useState<Record<string, LabelSize>>({}), of = (r: Row): LabelSize => own[r.id] ?? (r.cable ? "42x30" : "40x20");
  const groups = useMemo(() => Object.fromEntries(LABEL_SIZES.map((s) => [s, rows.filter((r) => of(r) === s)])) as Record<LabelSize, Row[]>, [rows, own]); // eslint-disable-line react-hooks/exhaustive-deps
  const [size, setSize] = useState<LabelSize>(LABEL_SIZES.find((s) => rows.some((r) => of(r) === s)) ?? "40x20"), [mode, setMode] = useState<LabelMode>("strich"), [show, setShow] = useState<string | null>(null);
  const [logo, setLogo] = useState<LabelLogo>("rntl");
  useEffect(() => { try { if (localStorage.getItem(KEY) === "lndnr") setLogo("lndnr"); } catch { /* ohne Speicher gilt RNTL */ } }, []);
  const pick = (l: LabelLogo) => { setLogo(l); try { localStorage.setItem(KEY, l); } catch { /* gilt dann nur bis zum Neuladen */ } };
  const L = LABELS[size], list = groups[size], cur = list.find((r) => r.id === show) ?? list[0], art = L.cable ? mode : "qr", ids = list.map((r) => r.id).join(","), url = (f: string, i: string) => `/api/label?ids=${i}&groesse=${size}&art=${art}&logo=${logo}&format=${f}`;
  return (
    <div className="split"><div className="flex flex-col gap-3 min-w-0">
      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">{LABEL_SIZES.map((s) => <button key={s} type="button" aria-pressed={s === size} data-on={s === size} className="tile !flex-row justify-between" onClick={() => { setSize(s); setShow(null); }}><span><b className="block text-[18px]">{LABELS[s].title}</b><span className="text-muted">{LABELS[s].use}</span></span><b className="disp" style={{ fontSize: 30, lineHeight: 1.1 }}>{groups[s].length}</b></button>)}</div>
      <div className="rounded-2xl p-6 sm:p-10 flex flex-wrap items-center justify-center gap-10 min-h-[420px]" style={{ background: "#d9d7d2", color: "#0e0e10" }}>{cur ? <><figure className="flex flex-col gap-3">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={url("svg", cur.id)} alt={`Etikett ${cur.number}`} style={{ width: (L.dots[0] / 11.811) * (L.cable ? 9 : 10), maxWidth: "100%" }} /><figcaption>{L.title}{L.cable ? ", gestrichelt ist durchsichtig" : ""}</figcaption></figure><p className="max-w-[340px] text-[17px]">{NOTE[L.cable ? mode : size]}</p></> : <p className="text-[17px]">Für diese Rolle steht gerade nichts an. Rechts kannst du je Gerät eine andere Rolle wählen.</p>}</div>
    </div>
      <aside className="over flex flex-col gap-4"><div><h2>{L.title}</h2><span className="text-muted">{L.use}</span></div>
        {L.cable ? <div className="seg" role="group" aria-label="Wo klebt das Etikett">{([["strich", "Ums Kabel"], ["qr", "Flach geklebt"]] as const).map(([m, t]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{t}</button>)}</div> : <div className="flex flex-col gap-2"><span id="etikett-logo">Logo auf dem Etikett</span><div className="seg" role="group" aria-labelledby="etikett-logo">{LOGOS.map(([l, t]) => <button key={l} type="button" aria-pressed={logo === l} onClick={() => pick(l)}>{t}</button>)}</div></div>}
        <div className="inset"><b className="block">{L.ribbon}</b><span className="text-muted">{L.ribbonInfo}</span></div>
        <div className="rows max-h-[360px] overflow-y-auto">{(list.length ? list : rows).map((r) => <div key={r.id} className="py-2 flex items-center gap-3"><button type="button" className="flex-1 min-w-0 text-left flex gap-3" onClick={() => { setSize(of(r)); setShow(r.id); }}><b className="disp w-[68px] flex-none text-[17px]">{r.number}</b><span className="truncate">{r.name}</span></button><select className="in !w-auto !min-h-0 !py-1 !text-[14px]" aria-label={`Rolle für ${r.number}`} value={of(r)} onChange={(e) => { const v = e.target.value as LabelSize; setOwn((o) => ({ ...o, [r.id]: v })); }}>{LABEL_SIZES.map((s) => <option key={s} value={s}>{LABELS[s].title}</option>)}</select></div>)}</div>
        {list.length ? <><a className="btn btn-main" href={url("pdf", ids)} target="_blank">{list.length === 1 ? "1 Etikett drucken" : `${list.length} Etiketten drucken`}</a>{cur ? <a className="btn" href={url("png", cur.id)}>{cur.number} als Bild für die NIIMBOT-App</a> : null}<Act action={markLabeled} data={{ ids }} className="link">Ohne Druck als beklebt vermerken</Act><p className="hint">Das PDF hat eine Seite je Etikett in Originalgröße. Wähle beim Drucken „Tatsächliche Größe“.</p></> : null}</aside></div>
  );
}
