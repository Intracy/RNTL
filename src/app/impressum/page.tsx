import { Shell } from "@/components/public-shell";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "Impressum" }; export const dynamic = "force-dynamic";
export default async function P() { return <Shell><h1 className="mb-6">Impressum</h1><div className="prose-text">{(await getSettings()).imprint}</div></Shell>; }
