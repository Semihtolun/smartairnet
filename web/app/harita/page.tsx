import type { Metadata } from "next";
import AirField from "@/components/AirField";
import MapView from "@/components/MapView";
import { getSnapshot, hazeOf, windVectors } from "@/lib/snapshot";

export const metadata: Metadata = {
  title: "Harita — SmartAirNet",
};

export const revalidate = 300;

export default async function HaritaPage() {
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
