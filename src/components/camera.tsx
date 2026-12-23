"use client";
import { useEffect, useRef, useState } from "react";
/** Kamera-Scanner für QR-Code und Code 128. Nutzt den Leser des Browsers, sonst die mitgelieferte Ersatzlösung. */
export function Camera({ onCode, paused }: { onCode: (code: string) => void; paused?: boolean }) {
  const v = useRef<HTMLVideoElement>(null), [err, setErr] = useState(""), cb = useRef(onCode), stop = useRef(paused);
  useEffect(() => { cb.current = onCode; stop.current = paused; });
  useEffect(() => {
    let live = true, stream: MediaStream | undefined, last = "", at = 0;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Die Kamera funktioniert nur über eine sichere Adresse mit https.");
        const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
        prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith(".wasm") ? "/zxing_reader.wasm?v=3" : prefix + p) } });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (!live || !v.current) return stream.getTracks().forEach((t) => t.stop());
        v.current.srcObject = stream; await v.current.play(); const d = new BarcodeDetector({ formats: ["qr_code", "code_128"] });
        while (live) { if (!stop.current && v.current && v.current.readyState >= 2) { const [c] = await d.detect(v.current).catch(() => []); if (c && (c.rawValue !== last || Date.now() - at > 2500)) { last = c.rawValue; at = Date.now(); navigator.vibrate?.(60); cb.current(c.rawValue); } } await new Promise((r) => setTimeout(r, 140)); }
      } catch (e) { const n = (e as Error).name; setErr(n === "NotAllowedError" ? "Der Zugriff auf die Kamera ist gesperrt. Erlaube ihn in den Einstellungen deines Browsers." : n === "NotFoundError" ? "Dieses Gerät hat keine Kamera." : (e as Error).message); }
    })();
    return () => { live = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return err ? <p className="note">{err} Du kannst die Nummer auch eintippen.</p> : <div className="relative rounded-2xl overflow-hidden bg-black" style={{ aspectRatio: "4 / 3" }}><video ref={v} muted playsInline className="w-full h-full object-cover" /><span aria-hidden className="absolute inset-[18%] rounded-2xl" style={{ boxShadow: "0 0 0 3px #f4f2ee, 0 0 0 999px rgb(0 0 0 / .35)" }} /></div>;
}
