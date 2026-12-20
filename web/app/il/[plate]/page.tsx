import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import IlCizimi from "@/components/IlCizimi";
import IlOzeti from "@/components/IlOzeti";
import provinces from "@/data/provinces.json";
import { getSnapshot } from "@/lib/snapshot";
import { locative } from "@/lib/tr";

type Province = { plate: number; name: string; lat: number; lon: number };

/**
 * Sayfa ilk istenince üretilir ve 5 dakika saklanır (/harita ile aynı): her
 * ziyaret Firestore'u okumasın. Boş liste, 81 ilin derlemede üretilmesini önler;
 * `force-static` olmadan Next 15.0 boş listeyi dinamik sayar ve hiç saklamaz.
 */
export const dynamic = "force-static";
export const revalidate = 300;
export function generateStaticParams() {
  return [];
}

/** Sekme başlığı, arama sonucu ve paylaşım kartı ilin adını taşısın. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ plate: string }>;
}): Promise<Metadata> {
  const { plate } = await params;
  const il = (provinces as Province[]).find((p) => p.plate === Number(plate));
  if (!il) return { title: "İl bulunamadı — SmartAirNet" };
  const title = `${il.name} trafik ve hava kalitesi grafikleri — SmartAirNet`;
  const description = `${locative(il.name)} son günlerin trafik yoğunluğu ve resmî istasyonlarda ölçülen hava kalitesi, aynı zaman ekseninde.`;
  const images = [
    {
      url: `/api/il-gorseli/${il.plate}/yatay`,
      width: 1200,
      height: 630,
      type: "image/png",
      alt: `${il.name}: il merkezindeki anlık durum ve ilin sınırları`,
    },
  ];
  return {
    title,
    description,
    // Kök düzendeki openGraph'ın yerine geçer: site bilgileri burada yinelenir
    openGraph: { type: "website", locale: "tr_TR", siteName: "SmartAirNet", title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** İlin özeti. İl seçici ve grafikler app/il/layout.tsx'te: il değişince yerinde kalırlar. */
export default async function ProvincePage({
  params,
}: {
  params: Promise<{ plate: string }>;
}) {
  const { plate } = await params;
  const il = (provinces as Province[]).find((p) => p.plate === Number(plate));
  if (!il) notFound();
  const { snapshot } = await getSnapshot();

  return (
    <header className="iu-ust">
      <div className="iu-baslik">
        {/* Harf sayısı: dar ekranda uzun ad ("Afyonkarahisar") bölünmeden sığsın (globals.css) */}
        <h1 style={{ "--harf": il.name.length } as CSSProperties}>{il.name}</h1>
        <span className="iu-plaka" aria-label={`Plaka ${il.plate}`}>
          {String(il.plate).padStart(2, "0")}
        </span>
      </div>
      <IlCizimi plate={il.plate} name={il.name} lon={il.lon} lat={il.lat} />
      <div className="iu-veri">
        {snapshot ? (
          <IlOzeti plate={il.plate} name={il.name} snapshot={snapshot} />
        ) : (
          <p className="notice">Anlık veri şu an alınamıyor. Birkaç dakika sonra yeniden deneyin.</p>
        )}
      </div>
    </header>
  );
}
