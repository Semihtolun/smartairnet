import { unstable_cache } from "next/cache";
import type { Wind } from "@/components/AirField";
import { db, type Snapshot, type WeatherRecord } from "@/lib/firebase";
import { dominantPollutant } from "@/lib/aqi";
import { ortanca } from "@/lib/karisim";
import provinces from "@/data/provinces.json";

/**
 * Yalnızca Firestore'daki gerçek snapshot okunur. Firebase bağlı değilse ya
 * da henüz veri yoksa sayfa boş durumu gösterir. Model tahminiyle doldurulan
 * "demo modu" bilerek kaldırıldı (CLAUDE.md, karar 1: yalnızca ölçüm).
 */
export async function getSnapshot(): Promise<{ snapshot: Snapshot | null; error: string | null }> {
  try {
    const doc = await db().collection("snapshots").doc("latest").get();
    return { snapshot: doc.exists ? (doc.data() as Snapshot) : null, error: null };
  } catch (err) {
    console.warn("Firestore okunamadı:", (err as Error).message);
    return { snapshot: null, error: "Veritabanına bağlanılamadı." };
  }
}

const PLACE = new Map<number, { lon: number; lat: number }>(
  (provinces as { plate: number; lon: number; lat: number }[]).map((p) => [p.plate, { lon: p.lon, lat: p.lat }])
);

/** Zemindeki akış için il merkezlerindeki rüzgâr vektörleri (km/s, v kuzey yönü). */
export function windVectors(snapshot: Snapshot): Wind[] {
  return ((snapshot.weather ?? []) as any[])
    .filter((w) => w.wind_speed_10m != null && w.wind_direction_10m != null && PLACE.has(w.plate))
    .map((w) => {
      // Meteorolojik yön "nereden"; akış rüzgârın estiği yöne
      const to = ((w.wind_direction_10m + 180) * Math.PI) / 180;
      const { lon, lat } = PLACE.get(w.plate)!;
      return { lon, lat, u: w.wind_speed_10m * Math.sin(to), v: w.wind_speed_10m * Math.cos(to) };
    });
}

/**
 * Zemindeki izlerin puslanması (0–1): resmî ölçümü olan illerde havası
 * "İyi" olmayanların oranı. Ölçüm yoksa nötr bir değer.
 */
export function hazeOf(snapshot: Snapshot): number {
  const measured = (((snapshot as any).air_province ?? []) as any[])
    .filter((r) => r.source === "station")
    .map((r) => dominantPollutant(r))
    .filter(Boolean);
  // Birkaç ilin ölçümü Türkiye'nin tamamını temsil etmez
  if (measured.length < 10) return 0.3;
  return measured.filter((d) => d!.category.level > 0).length / measured.length;
}

export type KarisimNokta = { ts: string; m: number };

/**
 * Son 24 saatte illerin ortanca karışım yüksekliği (tanıtım sayfasındaki
 * grafik). Günde ~50 geçmiş kayıt okur; Firestore kotası için sonuç
 * saatte bir yenilenir ve yalnızca gereken alanlar çekilir.
 */
export const getKarisimGunu = unstable_cache(
  async (): Promise<KarisimNokta[]> => {
    try {
      const since = new Date(Date.now() - 24 * 3600_000).toISOString().replace(/\.\d{3}Z$/, "Z");
      const q = await db()
        .collection("snapshots")
        .where("ts", ">=", since)
        .orderBy("ts")
        .select("ts", "weather")
        .get();
      return q.docs
        .filter((d) => d.id !== "latest")
        .map((d) => {
          const { ts, weather } = d.data() as { ts: string; weather?: WeatherRecord[] };
          const v = (weather ?? []).map((w) => w.boundary_layer_height).filter((x): x is number => x != null);
          return v.length >= 60 ? { ts, m: Math.round(ortanca(v)) } : null;
        })
        .filter((x): x is KarisimNokta => x !== null);
    } catch (err) {
      console.warn("Karışım yüksekliği geçmişi okunamadı:", (err as Error).message);
      return [];
    }
  },
  ["karisim-gunu"],
  { revalidate: 3600 }
);
