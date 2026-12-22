import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { answerCrew } from "@/actions/public";
import { Act } from "@/components/client";
import { Shell } from "@/components/public-shell";
import { crew, db, projects } from "@/db";
import { range } from "@/lib/format";
export const metadata = { title: "Verfügbarkeit" };
export default async function Team({ params }: { params: Promise<{ token: string }> }) { const { token } = await params, [r] = await db.select({ c: crew, p: projects }).from(crew).innerJoin(projects, eq(projects.id, crew.projectId)).where(eq(crew.token, token)); if (!r) notFound(); return <Shell><section className="over flex flex-col gap-4"><h1>Hast du Zeit, {r.c.name.split(" ")[0]}?</h1><div className="kv text-[17px]"><span>Produktion</span><span>{r.p.name}</span><span>Zeitraum</span><span>{range(r.c.startsOn, r.c.endsOn, true)}</span>{r.p.venue ? <><span>Ort</span><span>{r.p.venue}</span></> : null}<span>Aufgabe</span><span>{r.c.role}</span></div>{r.c.state === "zugesagt" || r.c.state === "abgesagt" ? <p className="inset">Du hast {r.c.state}. Du kannst deine Antwort noch ändern.</p> : null}<div className="grid grid-cols-2 gap-3"><Act action={answerCrew} data={{ token, yes: true }} className="btn btn-main">Ich bin dabei</Act><Act action={answerCrew} data={{ token, yes: false }}>Leider nicht</Act></div></section></Shell>; }
