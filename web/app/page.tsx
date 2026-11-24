import MapView from "@/components/MapView";
import { db, type Snapshot } from "@/lib/firebase";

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

  return <MapView snapshot={snapshot} />;
}
