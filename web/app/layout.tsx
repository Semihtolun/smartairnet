import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans } from "next/font/google";
import TopBar from "@/components/TopBar";
import "./globals.css";

// Funnel Sans metin, Funnel Display başlık ve büyük rakamlar için (Refract
// teması). İkisi de Türkçe karakterleri (ğ, ş, ı, İ) latin-ext ile destekler
// ve tablo hizalı rakam (tabular-nums) verir.
const sans = Funnel_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-funnel-sans",
  adjustFontFallback: false,
});

const display = Funnel_Display({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500"],
  display: "swap",
  variable: "--font-funnel-display",
  // Next bu yazı tipi için yedek font ölçülerini bilmiyor; uyarı vermesin
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "SmartAirNet — Türkiye hava kalitesi ve trafik haritası",
  description:
    "Türkiye'nin 81 ilinde hava kalitesi ölçümlerini ve trafik yoğunluğunu aynı harita üzerinde gösteren, aralarındaki ilişkiyi inceleyen akademik bilgi sistemi.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f5" },
    { media: "(prefers-color-scheme: dark)", color: "#05131d" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={`${sans.variable} ${display.variable}`}>
      <body>
        <TopBar />
        {children}
      </body>
    </html>
  );
}
