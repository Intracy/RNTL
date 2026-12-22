"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import type { Result } from "@/lib/action";
import { Copy } from "./client";
/** Formular, dessen Antwort ein Geheimnis enthält, das nur einmal gezeigt wird. */
export function SecretForm({ action, submit, field, note, children, intro }: { action: (p: Result | null, fd: FormData) => Promise<Result>; submit: string; field: string; note: string; children: ReactNode; intro?: string }) {
  const [secret, set] = useState<Record<string, string> | null>(null), [err, setErr] = useState(""), [busy, start] = useTransition(), router = useRouter(), ref = useRef<HTMLFormElement>(null);
  return <form ref={ref} className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { setErr(""); const r = await action(null, fd); if (r.ok) { set(r.data as Record<string, string>); ref.current?.reset(); router.refresh(); } else setErr(r.error); }); }}>{children}{err ? <p role="alert" className="note" style={{ boxShadow: "inset 0 0 0 1.5px var(--red)" }}>{err}</p> : null}{secret?.[field] ? <div className="inset flex flex-col gap-2" role="status">{intro ? <b className="font-semibold">{intro}{secret.email ? `: ${secret.email}` : ""}</b> : null}<code className="text-[18px] break-all select-all">{secret[field]}</code><span className="text-muted">{note}</span><Copy text={secret[field]} className="btn btn-sm self-start">Kopieren</Copy></div> : null}<button className="btn btn-strong self-start" disabled={busy}>{busy ? "Moment …" : submit}</button></form>;
}
