import { unstable_cache } from "next/cache";
import { db, type AirRecord, type TrafficRecord } from "@/lib/firebase";

/** [zaman, { plaka: [tıkanıklık 0–1, PM10 µg/m³] }] */
export type GecmisKaydi = [string, Record<number, [number | null, number | null]>];

/**
 * Bütün illerin son 7 günü, tek okumada.
 *
 * Kayıtlar il bazında değil tur bazında saklanır: bir ili okumakla 81 ili
 * okumak aynı sayıda Firestore okumasıdır. Bu yüzden il başına değil hepsi
 * için bir kez okunur ve yarım saat saklanır (günlük ücretsiz sınır 50.000).
 */
export const getGecmis = unstable_cache(
  async (): Promise<GecmisKaydi[]> => {
    const since = new Date(Date.now() - 168 * 3600_000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const q = await db()
      .collection("snapshots")
      .where("ts", ">=", since)
      .orderBy("ts")
      .select("ts", "traffic", "air_province")
      .get();

    return q.docs
      .filter((d) => d.id !== "latest")
      .map((d): GecmisKaydi => {
        const s = d.data() as { ts: string; traffic?: TrafficRecord[]; air_province?: (AirRecord & { source: string | null })[] };
        const iller: GecmisKaydi[1] = {};
        for (const t of s.traffic ?? []) {
          // Düşük güvenilirlikli trafik ölçümü grafiğe girmez (analizle tutarlı)
          if (t.idx != null && !t.low_conf) iller[t.plate] = [Math.round(t.idx * 1000) / 1000, null];
        }
        for (const a of s.air_province ?? []) {
          // Yalnızca ÖLÇÜM (CLAUDE.md, karar 1): model tahmini grafiğe girmez
          if (a.source === "station" && a.pm10 != null) iller[a.plate] = [iller[a.plate]?.[0] ?? null, a.pm10];
        }
        return [s.ts, iller];
      })
      .filter(([, iller]) => Object.keys(iller).length > 0);
  },
  ["gecmis-7-gun"],
  { revalidate: 1800 }
);
