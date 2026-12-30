"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/Icons";
import { ULUSAL_AG, WAQI } from "@/lib/havaKaynagi";
import { useSayfalar } from "@/lib/sayfalar";

const KAYNAKLAR = [
  // İki hava kaynağı da zorunlu atıftır (CLAUDE.md, karar 32)
  { ne: "Hava ölçümü", ad: ULUSAL_AG.ad, href: ULUSAL_AG.adres },
  { ne: "Hava verisini aktaran", ad: WAQI.ad, href: WAQI.adres },
  { ne: "Trafik", ad: "TomTom", href: "https://www.tomtom.com" },
  { ne: "Meteoroloji", ad: "Open-Meteo", href: "https://open-meteo.com" },
  { ne: "Harita verisi", ad: "© OpenStreetMap katkıcıları", href: "https://www.openstreetmap.org/copyright" },
  { ne: "Harita altlığı", ad: "OpenFreeMap", href: "https://openfreemap.org" },
];

/**
 * Ortak alt bilgi (layout.tsx). Harita sayfasında yoktur: harita ekranın
 * tamamını kaplar. "Resmî görüş değildir" notu yalnızca buradadır; sayfalara
 * ayrıca yazmayın. Kurum logosu kullanılmaz.
 */
export default function AltBilgi() {
  const pathname = usePathname() ?? "/";
  const sayfalar = useSayfalar();
  if (pathname.startsWith("/harita")) return null;

  return (
    <footer className="alt-bilgi">
      <div className="ab-ic">
        <div className="ab-tanim">
          <Link href="/" className="ab-marka" aria-label="SmartAirNet ana sayfa">
            <BrandMark size={28} />
            SmartAirNet
          </Link>
          <p>Türkiye'nin 81 ilinde trafik ile hava kirliliği arasındaki ilişkiyi inceleyen öğrenci araştırma projesi.</p>
        </div>

        <nav aria-labelledby="ab-sayfalar">
          <h2 id="ab-sayfalar">Sayfalar</h2>
          <ul>
            {sayfalar.map((s) => (
              <li key={s.label}>
                <Link href={s.href} aria-current={s.aktif ? "page" : undefined}>
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section aria-labelledby="ab-kaynaklar">
          <h2 id="ab-kaynaklar">Veri kaynakları</h2>
          <ul>
            {KAYNAKLAR.map((k) => (
              <li key={k.ad}>
                <span>{k.ne}</span> <a href={k.href}>{k.ad}</a>
              </li>
            ))}
          </ul>
        </section>

        <div className="ab-alt">
          <p>
            TÜBİTAK 2209-A Üniversite Öğrencileri Araştırma Projeleri Destekleme Programı kapsamında, Karadeniz Teknik
            Üniversitesi'nde yürütülüyor.
          </p>
          <p>Sitedeki içerik proje ekibine aittir; TÜBİTAK'ın ya da üniversitenin resmî görüşü değildir.</p>
        </div>
      </div>
    </footer>
  );
}