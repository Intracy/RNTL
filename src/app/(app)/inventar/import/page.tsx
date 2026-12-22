import { importCsv } from "@/actions/inventory";
import { Form } from "@/components/client";
import { Head } from "@/components/ui";
import { CATEGORY_NAMES } from "@/lib/domain";
import { pageUser } from "@/lib/session";
export const metadata = { title: "Import und Export" };
export default async function Import() {
  await pageUser("inventar.bearbeiten"); const vorlage = "\ufeffInventarnummer;Hersteller;Modell;Kategorie;Menge;Seriennummer;Lagerort;Kaufdatum;Kaufpreis netto;Händler;Tagespreis;Notizen\r\n;Sony;FX3;Kamera;1;1234567;Regal 2;15.07.2024;4200,00;Fotohaus Beispiel;95;\r\n";
  return <><Head title="Import und Export" /><div className="grid lg:grid-cols-2 gap-5 items-start"><section className="over flex flex-col gap-4"><h2>Liste einlesen</h2><p className="text-muted">CSV aus Excel, Numbers oder Rentman. Pflicht sind nur die Spalten Modell und Kategorie. Gleiche Modelle legt Standby nur einmal an.</p><Form action={importCsv} submit="Importieren" className="flex flex-col gap-4"><input className="in" type="file" name="file" accept=".csv,text/csv" required aria-label="CSV-Datei" /></Form><p className="hint">Kategorien: {CATEGORY_NAMES.join(", ")}. Steht in einer Zeile ein Fehler, wird nichts übernommen.</p><a className="btn self-start" download="Standby Vorlage.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(vorlage)}`}>Vorlage herunterladen</a></section><section className="card flex flex-col gap-4"><h2>Exportieren</h2><p className="text-muted">Öffnet sich direkt in Excel oder Numbers.</p><a className="btn self-start" href="/api/export?was=inventar">Inventar als CSV</a></section></div></>;
}
