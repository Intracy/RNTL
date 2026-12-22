import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/client";
import "./globals.css";

export const metadata: Metadata = { title: { default: "standby.", template: "%s | standby." }, description: "Rental Management für Medientechnik", manifest: "/manifest.webmanifest", icons: { icon: "/icon-standby.svg", apple: "/apple-touch-icon.png" }, robots: { index: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1e1e1f" };

export default async function Root({ children }: { children: ReactNode }) {
  const t = (await cookies()).get("thema")?.value, theme = t === "hell" || t === "auto" ? t : "dunkel";
  return (
    <html lang="de" data-theme={theme === "auto" ? "dunkel" : theme} suppressHydrationWarning>
      <head>{theme === "auto" ? <script dangerouslySetInnerHTML={{ __html: `matchMedia("(prefers-color-scheme: light)").matches&&(document.documentElement.dataset.theme="hell")` }} /> : null}</head>
      <body><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
