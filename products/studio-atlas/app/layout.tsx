import type { Metadata, Viewport } from "next";
import "./globals.css";
import "../components/VisualFactoryStage.css";
import "./studio-themes.css";
import { StudioAppearance } from "../components/StudioAppearance";

export const metadata: Metadata = {
  title: "Studio Atlas",
  description: "Crea Percorsi da vivere in Atlas",
  icons: {icon: "/pwa/icon-192.png", apple: "/pwa/icon-180.png"},
  appleWebApp: {capable: true, title: "Studio Atlas"},
};

export const viewport: Viewport = {themeColor: "#244f45"};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="it">
      <head><link rel="manifest" href="/pwa/manifest.webmanifest" crossOrigin="use-credentials" /></head>
      <body><StudioAppearance />{children}</body>
    </html>
  );
}
