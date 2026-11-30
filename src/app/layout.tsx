import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "DEMO KZ — CS2 Demo Analyzer", description: "Загрузка и анализ демо матчей CS2. Подготовка хайлайтов.", applicationName: "DEMO KZ" };
export const viewport: Viewport = { themeColor: "#090a0b", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ru"><body>{children}</body></html>; }
