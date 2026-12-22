"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { Copy, useToast } from "./client";
import { In } from "./ui";
export function TwoFactor({ on }: { on: boolean }) {
  const [step, setStep] = useState<"start" | "pw" | "code">("start"), [data, setData] = useState<{ svg: string; key: string; codes: string[] } | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), say = useToast(), router = useRouter();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setErr(""); setBusy(true);
    try {
      if (step === "pw") { const password = String(f.get("password")); if (on) { const { error } = await authClient.twoFactor.disable({ password }); if (error) return setErr("Das Passwort stimmt nicht."); say("Zwei-Faktor-Anmeldung ist aus."); setStep("start"); return router.refresh(); } const { data: d, error } = await authClient.twoFactor.enable({ password }); if (error || !d || !("totpURI" in d)) return setErr("Das Passwort stimmt nicht."); setData({ svg: await QRCode.toString(d.totpURI, { type: "svg", margin: 2 }), key: new URL(d.totpURI).searchParams.get("secret") ?? "", codes: d.backupCodes }); setStep("code"); }
      else { const { error } = await authClient.twoFactor.verifyTotp({ code: String(f.get("code")).replace(/\s/g, "") }); if (error) return setErr("Der Code stimmt nicht. Prüfe die Uhrzeit auf deinem Handy."); say("Zwei-Faktor-Anmeldung ist an."); setStep("start"); router.replace("/konto"); router.refresh(); }
    } finally { setBusy(false); }
  }
  if (step === "start") return <div className="flex flex-col gap-3 mt-2"><p className="text-muted">{on ? "Beim Anmelden fragt Standby nach einem Code aus deiner App." : "Schützt dein Konto auch dann, wenn jemand dein Passwort kennt. Du brauchst eine Authenticator-App oder deinen Passwortmanager."}</p><button type="button" className={`btn self-start ${on ? "" : "btn-main"}`} onClick={() => setStep("pw")}>{on ? "Ausschalten" : "Einrichten"}</button></div>;
  return <form key={step} onSubmit={submit} className="flex flex-col gap-4 mt-3">{step === "pw" ? <In label="Dein Passwort zur Bestätigung" name="password" type="password" autoComplete="current-password" required autoFocus /> : data ? <><p>Scanne den Code mit deiner App und gib die sechs Ziffern ein.</p><div className="w-48 rounded-xl overflow-hidden bg-white" dangerouslySetInnerHTML={{ __html: data.svg }} /><p className="hint break-all">Ohne Kamera: {data.key}</p><In label="Code aus der App" name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus /><div className="inset"><b className="font-semibold">Ersatzcodes</b><p className="text-muted">Speichere sie in deinem Passwortmanager. Jeder gilt einmal, falls dein Handy weg ist.</p><code className="grid grid-cols-2 gap-1 mt-2">{data.codes.map((c) => <span key={c}>{c}</span>)}</code><Copy text={data.codes.join("\n")} className="btn btn-sm mt-3">Alle kopieren</Copy></div></> : null}{err ? <p role="alert" className="note" style={{ boxShadow: "inset 0 0 0 1.5px var(--red)" }}>{err}</p> : null}<div className="flex gap-2"><button className="btn btn-main" disabled={busy}>{busy ? "Moment …" : step === "pw" ? (on ? "Ausschalten" : "Weiter") : "Bestätigen"}</button><button type="button" className="btn" onClick={() => { setStep("start"); setErr(""); }}>Abbrechen</button></div></form>;
}
