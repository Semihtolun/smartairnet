import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans } from "next/font/google";
import AltBilgi from "@/components/AltBilgi";
import TopBar from "@/components/TopBar";
import Erisilebilirlik from "@/components/Erisilebilirlik";
import { ON_YUKLEME } from "@/lib/erisilebilirlik";
import "./globals.css";
import "./erisilebilirlik.css";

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

const SITE_BASLIK = "SmartAirNet — Türkiye hava kalitesi ve trafik haritası";
const SITE_ACIKLAMA =
  "Türkiye'nin 81 ilinde hava kalitesi ölçümlerini ve trafik yoğunluğunu aynı harita üzerinde gösteren, aralarındaki ilişkiyi inceleyen akademik bilgi sistemi.";

// Paylaşım görselinin tam adresi için. Vercel bu değişkeni kendisi verir
// (bağlı alan adı varsa o); yerelde localhost.
const SITE_ADRESI = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ADRESI),
  title: SITE_BASLIK,
  description: SITE_ACIKLAMA,
  // Bağlantı paylaşılınca (WhatsApp, Telegram, sosyal medya) görünen kart.
  // Alt sayfa kendi openGraph'ını verirse bu nesnenin tamamı yerine geçer.
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: "SmartAirNet",
    title: SITE_BASLIK,
    description: SITE_ACIKLAMA,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f5" },
    { media: "(prefers-color-scheme: dark)", color: "#05131d" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: erişilebilirlik betiği <html>'e sınıf ve
    // data-theme ekler; React bunu uyuşmazlık sanmasın.
    <html lang="tr" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        {/* Kayıtlı erişilebilirlik ayarlarını sayfa çizilmeden uygula (titreme olmasın) */}
        <script dangerouslySetInnerHTML={{ __html: ON_YUKLEME }} />
      </head>
      <body>
        <TopBar />
        {children}
        <AltBilgi />
        <Erisilebilirlik />
      </body>
    </html>
  );
}
