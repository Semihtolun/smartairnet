import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import TopBar from "@/components/TopBar";
import "./globals.css";

// Manrope: Türkçe karakterleri (ğ, ş, ı, İ) tam destekler, rakamları
// tablo hizasında (tabular-nums) gösterebilir. Tek aile, tüm arayüz.
const manrope = Manrope({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "SmartAirNet — Türkiye hava kalitesi ve trafik haritası",
  description:
    "Türkiye'nin 81 ilinde hava kalitesi ölçümlerini ve trafik yoğunluğunu aynı harita üzerinde gösteren, aralarındaki ilişkiyi inceleyen akademik bilgi sistemi.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#16212b" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={manrope.variable}>
      <body>
        <TopBar />
        {children}
      </body>
    </html>
  );
}
