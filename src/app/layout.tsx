import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "CSDEMO — CS2 Demo Library", description: "CS2 demo library: загрузка и хранение демо матчей Counter-Strike 2.", applicationName: "CSDEMO" };
export const viewport: Viewport = { themeColor: "#090a0b", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ru"><body>{children}</body></html>; }
