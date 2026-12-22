"use client";
import { useState, type FormEvent } from "react";
import { In } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
const text = (e: { status?: number; code?: string } | null, fallback: string) => (e?.status === 429 ? "Zu viele Versuche. Warte eine Minute." : e?.status === 401 || e?.status === 400 ? fallback : "Die Anmeldung klappt gerade nicht. Versuche es gleich noch einmal.");
export function LoginForm({ next }: { next: string }) {
  const [step, setStep] = useState<"pw" | "code" | "backup">("pw"), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = () => { location.href = next; };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setErr("");
    try {
      if (step === "pw") {
        const { data, error } = await authClient.signIn.email({ email: String(f.get("email")).trim(), password: String(f.get("password")), rememberMe: f.get("stay") === "on" });
        if (error) return setErr(text(error, "E-Mail-Adresse oder Passwort stimmen nicht."));
        if ((data as { twoFactorRedirect?: boolean })?.twoFactorRedirect) return setStep("code"); return go();
      }
      const code = String(f.get("code")).replace(/\s/g, ""), { error } = step === "code" ? await authClient.twoFactor.verifyTotp({ code, trustDevice: f.get("trust") === "on" }) : await authClient.twoFactor.verifyBackupCode({ code });
      if (error) return setErr(text(error, "Der Code stimmt nicht.")); go();
    } finally { setBusy(false); }
  }
  return (
    <form key={step} onSubmit={submit} className="flex flex-col gap-5">
      {step === "pw" ? <><In label="E-Mail-Adresse" name="email" type="email" autoComplete="username" required autoFocus /><In label="Passwort" name="password" type="password" autoComplete="current-password" required /><label className="flex items-center gap-3"><input type="checkbox" name="stay" defaultChecked />Angemeldet bleiben</label></>
        : step === "code" ? <><In label="Code aus deiner Authenticator-App" name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={7} /><label className="flex items-center gap-3"><input type="checkbox" name="trust" />Auf diesem Gerät 30 Tage nicht mehr fragen</label></>
          : <In label="Einer deiner Ersatzcodes" name="code" required autoFocus />}
      {err ? <p role="alert" className="note" style={{ boxShadow: "inset 0 0 0 1.5px var(--red)" }}>{err}</p> : null}
      <button className="btn btn-main" disabled={busy}>{busy ? "Moment …" : "Anmelden"}</button>
      {step !== "pw" ? <button type="button" className="link self-start" onClick={() => { setErr(""); setStep(step === "code" ? "backup" : "code"); }}>{step === "code" ? "Ich habe mein Handy nicht dabei" : "Zurück zum Code aus der App"}</button> : <p className="hint">Passwort vergessen? Ein Admin kann dir ein neues Startpasswort geben.</p>}
    </form>
  );
}
