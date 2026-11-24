import MapView from "@/components/MapView";
import { db, type Snapshot } from "@/lib/firebase";
import { fetchDemoSnapshot } from "@/lib/demo";

export const revalidate = 300;

async function getSnapshot(): Promise<Snapshot | null> {
  // Asıl yol: Firestore'daki snapshot.
  try {
    const doc = await db().collection("snapshots").doc("latest").get();
    if (doc.exists) return doc.data() as Snapshot;
  } catch (err) {
    // Firebase henüz kurulmadıysa burası normaldir, çökme değildir.
    console.warn("Firestore okunamadı, demo veriye düşülüyor:", (err as Error).message);
  }

  // Yedek yol: Open-Meteo'dan canlı veri (anahtar gerektirmez).
  return fetchDemoSnapshot();
}

export default async function Home() {
  const snapshot = await getSnapshot();
  const isDemo = snapshot?.sources?.includes("open-meteo-demo") ?? false;

  const updatedAt = snapshot?.ts
    ? new Date(snapshot.ts).toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  const trafficCount = snapshot?.traffic?.length ?? 0;
  const airCount = snapshot?.air_model?.length ?? 0;
  const stationCount = snapshot?.air_stations?.length ?? 0;

  return (
    <main>
      <header className="site-header">
        <div>
          <h1>SmartAirNet</h1>
          <p className="tagline">Türkiye hava kirliliği ve trafik yoğunluğu bilgi sistemi</p>
        </div>
        {updatedAt && <div className="updated">Son güncelleme: {updatedAt}</div>}
      </header>

      {snapshot ? (
        <>
          {isDemo && (
            <div className="warning">
              <strong>Demo modu.</strong> Firestore henüz bağlı değil, bu yüzden hava kalitesi
              verisi doğrudan Open-Meteo&apos;dan canlı çekiliyor. Trafik katmanı için TomTom
              anahtarı, geçmiş veri ve analiz için Firebase kurulumu gerekir.
            </div>
          )}

          <MapView snapshot={snapshot} />

          <section className="stats">
            <div>
              <strong>{airCount}</strong>
              <span>il hava kalitesi verisi</span>
            </div>
            <div>
              <strong>{stationCount || "—"}</strong>
              <span>UHKİA istasyonu</span>
            </div>
            <div>
              <strong>{trafficCount}</strong>
              <span>il trafik örneklemi</span>
            </div>
          </section>

          <section className="limits">
            <h2>Veri hakkında</h2>
            <p>
              Hava kalitesi verileri T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı Ulusal
              Hava Kalitesi İzleme Ağı ve Open-Meteo (CAMS) kaynaklarından; trafik verileri TomTom
              Traffic API üzerinden alınmaktadır.
            </p>
            <p className="caveat">
              <strong>Sınırlamalar:</strong> İzleme istasyonlarının il bazında dağılımı eşit
              değildir; bazı illerde tek istasyon bulunurken büyükşehirlerde onlarca istasyon
              vardır. Trafik verisi, her ilin merkezinde seçilmiş tek bir arter noktasından
              örneklenir ve o ilin tamamını temsil etmez. Düşük güvenilirlikli trafik ölçümleri
              haritada soluk gösterilir ve istatistiksel analize dahil edilmez.
            </p>
            <p className="caveat">
              Bu sistem TÜBİTAK 2209-A Üniversite Öğrencileri Araştırma Projeleri Destekleme
              Programı kapsamında akademik amaçla geliştirilmektedir. Resmî bir uyarı veya sağlık
              tavsiyesi kaynağı değildir.
            </p>
          </section>
        </>
      ) : (
        <section className="empty">
          <h2>Henüz veri yok</h2>
          <p>
            Toplayıcı en az bir kez çalışmalı. GitHub deposunda{" "}
            <code>Actions → Veri Toplama → Run workflow</code> ile elle tetikleyin, veya
            ortam değişkenlerinin (<code>TOMTOM_API_KEY</code>,{" "}
            <code>FIREBASE_SERVICE_ACCOUNT</code>) tanımlı olduğunu kontrol edin.
          </p>
        </section>
      )}

      <footer>
        <p>
          Veri kaynakları: UHKİA (sim.csb.gov.tr) · Open-Meteo · TomTom · OpenStreetMap
        </p>
      </footer>
    </main>
  );
}
