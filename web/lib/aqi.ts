/**
 * Hava Kalitesi İndeksi (HKİ) kategorileri ve trafik seviyeleri.
 *
 * KAYNAK: T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı, Ulusal Hava
 * Kalitesi İndeksi Kesme Noktaları tablosu (sim.csb.gov.tr, bölge müdürlükleri
 * sayfalarında aynı tablo). Kasım 2026'da bu tabloyla karşılaştırılıp doğrulandı.
 *
 * Ulusal indeks 5 kirletici üzerinden hesaplanır: PM10, SO₂, NO₂, CO, O₃.
 * PM2.5 ulusal indekste YOKTUR: değeri bilgi kutusunda gösterilir ama
 * kategoriyi belirlemez.
 *
 * Renkler burada değil, lib/palette.ts içindedir. Bu dosya yalnızca
 * "hangi kademe" sorusunu cevaplar (0 = en iyi … 5 = en kötü).
 */

import type { StatusKey } from "@/lib/palette";

export type AqiCategory = {
  level: number;
  label: string;
  advice: string;
  status: StatusKey;
};

export const CATEGORIES: AqiCategory[] = [
  { level: 0, label: "İyi",       status: "good",     advice: "Hava kalitesi iyi, açık hava etkinlikleri için uygun." },
  { level: 1, label: "Orta",      status: "warning",  advice: "Hassas gruplar uzun süreli dış ortam aktivitesini sınırlayabilir." },
  { level: 2, label: "Hassas",    status: "serious",  advice: "Hassas gruplar için sağlıksız; yoğun aktiviteden kaçının." },
  { level: 3, label: "Sağlıksız", status: "critical", advice: "Herkes için sağlıksız; dış ortam aktivitesini azaltın." },
  { level: 4, label: "Kötü",      status: "critical", advice: "Çok sağlıksız; mümkünse dışarı çıkmayın." },
  { level: 5, label: "Tehlikeli", status: "critical", advice: "Acil durum koşulları; dış ortamdan kaçının." },
];

// Kirletici bazlı üst sınırlar (µg/m³), ulusal tablodan. Sıra CATEGORIES ile aynı:
// İyi, Orta, Hassas, Sağlıksız, Kötü, Tehlikeli.
const BREAKPOINTS: Record<string, number[]> = {
  pm10:             [50, 100, 260, 400, 520, Infinity],
  sulphur_dioxide:  [100, 250, 500, 850, 1100, Infinity],
  nitrogen_dioxide: [100, 200, 500, 1000, 2000, Infinity],
  carbon_monoxide:  [5500, 10000, 16000, 24000, 32000, Infinity],
  ozone:            [120, 160, 180, 240, 700, Infinity],
};

export function categorize(pollutant: string, value: number | null | undefined): AqiCategory | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const bps = BREAKPOINTS[pollutant];
  if (!bps) return null;
  const idx = bps.findIndex((limit) => value <= limit);
  return CATEGORIES[idx === -1 ? CATEGORIES.length - 1 : idx];
}

/** Bir ilin baskın kirleticisi: en kötü kategoriye yol açan parametre. */
export function dominantPollutant(
  record: Record<string, number | null | undefined>
): { pollutant: string; value: number; category: AqiCategory } | null {
  let worst: { pollutant: string; value: number; category: AqiCategory } | null = null;
  for (const pollutant of Object.keys(BREAKPOINTS)) {
    const value = record[pollutant];
    const category = categorize(pollutant, value);
    if (!category || value === null || value === undefined) continue;
    if (!worst || category.level > worst.category.level) {
      worst = { pollutant, value, category };
    }
  }
  return worst;
}

// --- Trafik ------------------------------------------------------------------

export type TrafficLevel = { level: number; label: string; status: StatusKey };

export const TRAFFIC_LEVELS: TrafficLevel[] = [
  { level: 0, label: "Akıcı",      status: "good" },
  { level: 1, label: "Hafif",      status: "warning" },
  { level: 2, label: "Orta",       status: "serious" },
  { level: 3, label: "Yoğun",      status: "critical" },
  { level: 4, label: "Çok yoğun",  status: "critical" },
];

export const TRAFFIC_RANGES = ["< %15", "%15–35", "%35–55", "%55–75", "> %75"];

/** Tıkanıklık indeksini (0 akıcı → 1 durmuş) kademeye çevirir. */
export function trafficLevel(idx: number | null | undefined): TrafficLevel | null {
  if (idx === null || idx === undefined || Number.isNaN(idx)) return null;
  if (idx < 0.15) return TRAFFIC_LEVELS[0];
  if (idx < 0.35) return TRAFFIC_LEVELS[1];
  if (idx < 0.55) return TRAFFIC_LEVELS[2];
  if (idx < 0.75) return TRAFFIC_LEVELS[3];
  return TRAFFIC_LEVELS[4];
}

export const POLLUTANT_LABELS: Record<string, string> = {
  pm10: "PM10",
  pm2_5: "PM2.5",
  nitrogen_dioxide: "NO₂",
  sulphur_dioxide: "SO₂",
  ozone: "O₃",
  carbon_monoxide: "CO",
};
