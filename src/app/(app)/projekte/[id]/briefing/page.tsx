import { Briefing } from "@/components/briefing";
import { Head } from "@/components/ui";
import { aiReady } from "@/lib/ai";
import { range } from "@/lib/format";
import { loadProject } from "@/lib/projects";
import { pageUser } from "@/lib/session";
export const metadata = { title: "Packliste aus Briefing" };
export default async function P({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; await pageUser("projekte.bearbeiten"); const { project: p } = await loadProject(id); return <><Head title="Packliste aus einer Anfrage" info={`${p.name}, ${range(p.startsOn, p.endsOn, true)}`} /><Briefing id={id} ai={aiReady()} /></>; }
