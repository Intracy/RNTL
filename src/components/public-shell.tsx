import Link from "next/link";
import type { ReactNode } from "react";
import { Mark, Word } from "./ui";
export const Shell = ({ children, extra = "", right, wide }: { children: ReactNode; extra?: string; right?: ReactNode; wide?: boolean }) => <div className={`mx-auto min-h-dvh flex flex-col p-4 sm:p-8 ${wide ? "max-w-[1500px]" : "max-w-3xl"}`}><header className="flex items-center justify-between gap-4 mb-8"><span className="flex items-center gap-3"><Mark size={34} /><Word size={27} extra={extra} /></span>{right}</header><main className="flex-1">{children}</main><footer className="flex flex-wrap gap-5 pt-12 text-muted"><Link href="/impressum">Impressum</Link><Link href="/datenschutz">Datenschutz</Link><Link href="/mietbedingungen">Mietbedingungen</Link></footer></div>;
/** Unsichtbares Feld gegen Spam-Programme. */
export const Trap = () => <label aria-hidden style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>Webseite<input name="website" tabIndex={-1} autoComplete="off" /></label>;
