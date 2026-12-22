import Link from "next/link";
import { Mark, Word } from "@/components/ui";
export default function NotFound() { return <main className="min-h-dvh flex flex-col items-center justify-center gap-5 p-6 text-center"><div className="flex items-center gap-3"><Mark size={40} /><Word size={34} /></div><h1>Hier ist nichts auf Sendung</h1><p className="text-muted max-w-md">Diese Seite gibt es nicht oder nicht mehr.</p><Link className="btn btn-main" href="/">Zur Startseite</Link></main>; }
