import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SmartAirNet — Türkiye Hava Kirliliği ve Trafik Yoğunluğu Haritası",
  description:
    "Türkiye genelinde hava kalitesi ve trafik yoğunluğunu gerçek zamanlı olarak gösteren web tabanlı bilgi sistemi.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
