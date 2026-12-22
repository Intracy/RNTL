import { Empty } from "@/components/ui";
import { pageUser } from "@/lib/session";
export default async function P() { await pageUser(); return <Empty title="Dafür fehlt dir das Recht">Frag einen Admin, wenn du diesen Bereich brauchst.</Empty>; }
