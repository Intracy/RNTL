import { reportDamage } from "@/actions/care";
import { Form } from "@/components/client";
import { Area, Check, Head, In } from "@/components/ui";
import { can, pageUser } from "@/lib/session";
export const metadata = { title: "Schaden melden" };
export default async function Schaden({ searchParams }: { searchParams: Promise<{ code?: string }> }) { const me = await pageUser("scan"), { code } = await searchParams; return <div className="max-w-xl flex flex-col gap-5"><Head title="Was ist kaputt?" /><Form action={reportDamage} submit="Schaden speichern" className="over flex flex-col gap-4"><input type="hidden" name="to" value={can(me, "care") ? "/care" : "/scan"} /><In label="Inventarnummer oder Code" name="code" defaultValue={code} required placeholder="L-002" /><In label="Kurz beschrieben" name="title" required placeholder="Reflektor verbogen" /><Area label="Was ist passiert?" name="description" /><In label="Fotos" name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple /><Check label="Bis zur Reparatur sperren" name="blocks" defaultChecked /><Check label="Dem Kunden berechnen" name="chargeCustomer" /></Form></div>; }
