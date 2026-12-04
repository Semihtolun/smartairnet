import AirField, { type Wind } from "@/components/AirField";
import MapView from "@/components/MapView";
import { db, type Snapshot } from "@/lib/firebase";
import { dominantPollutant } from "@/lib/aqi";
import provinces from "@/data/provinces.json";

const PLACE = new Map<number, { lon: number; lat: number }>(
  (provinces as { plate: number; lon: number; lat: number }[]).map((p) => [p.plate, { lon: p.lon, lat: p.lat }])
);

/** Zemindeki akış için il merkezlerindeki rüzgâr vektörleri (km/s, v kuzey yönü). */
function windVectors(snapshot: Snapshot): Wind[] {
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
function hazeOf(snapshot: Snapshot): number {
  const measured = (((snapshot as any).air_province ?? []) as any[])
    .filter((r) => r.source === "station")
    .map((r) => dominantPollutant(r))
    .filter(Boolean);
  if (!measured.length) return 0.3;
  return measured.filter((d) => d!.category.level > 0).length / measured.length;
}

export const revalidate = 300;

/**
 * Yalnızca Firestore'daki gerçek snapshot okunur. Firebase bağlı değilse ya
 * da henüz veri yoksa sayfa boş durumu gösterir. Model tahminiyle doldurulan
 * "demo modu" bilerek kaldırıldı (CLAUDE.md, karar 1: yalnızca ölçüm).
 */
async function getSnapshot(): Promise<{ snapshot: Snapshot | null; error: string | null }> {
  try {
    const doc = await db().collection("snapshots").doc("latest").get();
    return { snapshot: doc.exists ? (doc.data() as Snapshot) : null, error: null };
  } catch (err) {
    console.warn("Firestore okunamadı:", (err as Error).message);
    return { snapshot: null, error: "Veritabanına bağlanılamadı." };
  }
}

export default async function Home() {
  const { snapshot, error } = await getSnapshot();

  if (!snapshot) {
    return (
      <main className="page">
        <section className="empty-state">
          <h1>Harita için henüz veri yok</h1>
          <p>
            {error
              ? "Site veritabanına bağlanamadı. web/.env.local dosyasında FIREBASE_SERVICE_ACCOUNT değerinin tanımlı olduğunu kontrol edin."
              : "Veri toplayıcı henüz hiç çalışmadı. GitHub'da Actions → Veri Toplama → Run workflow ile ilk turu başlatın; birkaç dakika sonra bu sayfayı yenileyin."}
          </p>
        </section>
      </main>
    );
  }

  return (
    <div className="scene">
      <AirField winds={windVectors(snapshot)} haze={hazeOf(snapshot)} />
      <MapView snapshot={snapshot} />
    </div>
  );
}
