import IlSayfasi from "@/components/IlSayfasi";
import provinces from "@/data/provinces.json";

/**
 * /il/[plate] sayfalarının ortak çerçevesi: il seçici ve grafikler.
 *
 * Çerçeve il değişince yerinde kalır (yalnızca page.tsx yeniden gelir): seçim
 * kutusunda klavye odağı, seçili zaman aralığı ve yoğun yer haritası korunur.
 */
export default function IlLayout({ children }: { children: React.ReactNode }) {
  const iller = (provinces as { plate: number; name: string }[]).map((p) => ({ plate: p.plate, name: p.name }));
  return (
    <main className="page">
      <IlSayfasi iller={iller}>{children}</IlSayfasi>
    </main>
  );
}
