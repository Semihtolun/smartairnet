import { unstable_cache } from "next/cache";
import { db, type AirRecord, type TrafficRecord, type WeatherRecord } from "@/lib/firebase";
import type { Son24, Son24Saat } from "@/lib/son24";

/** Bir ilin bir turdaki kaydı: [tıkanıklık 0–1, PM10 µg/m³, karışım yüksekliği m, rüzgâr km/s, rüzgâr yönü °] */
type IlKaydi = [number | null, number | null, number | null, number | null, number | null];

/** [zaman, { plaka: il kaydı }] */
export type GecmisKaydi = [string, Record<number, IlKaydi>];

const YENILEME_SN = 1800;

const yuvarla = (v: number | null | undefined, carpan = 1) => (v == null ? null : Math.round(v * carpan) / carpan);

/**
 * Bütün illerin son 7 günü, tek okumada.
 *
 * Kayıtlar il bazında değil tur bazında saklanır: bir ili okumakla 81 ili
 * okumak aynı sayıda Firestore okumasıdır. Bu yüzden il başına değil hepsi
 * için bir kez okunur ve yarım saat saklanır (günlük ücretsiz sınır 50.000).
 * İl grafikleri (/api/history) ve haritadaki "Son 24 saat" (/api/son24) bu
 * tek okumayı paylaşır; ikisi için ayrı sorgu açmayın.
 *
 * Kaydın biçimi değişirse önbellek anahtarını da değiştirin: eski biçimli
 * kayıt yarım saat daha sunulur.
 */
const oku = unstable_cache(
  async (): Promise<{ okundu: number; kayitlar: GecmisKaydi[] }> => {
    const since = new Date(Date.now() - 168 * 3600_000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const q = await db()
      .collection("snapshots")
      .where("ts", ">=", since)
      .orderBy("ts")
      .select("ts", "traffic", "air_province", "weather")
      .get();

    const kayitlar = q.docs
      .filter((d) => d.id !== "latest")
      .map((d): GecmisKaydi => {
        const s = d.data() as {
          ts: string;
          traffic?: TrafficRecord[];
          air_province?: (AirRecord & { source: string | null })[];
          weather?: WeatherRecord[];
        };
        const iller: GecmisKaydi[1] = {};
        const il = (plate: number) => (iller[plate] ??= [null, null, null, null, null]);
        for (const t of s.traffic ?? []) {
          // Düşük güvenilirlikli trafik ölçümü grafiğe girmez (analizle tutarlı)
          if (t.idx != null && !t.low_conf) il(t.plate)[0] = yuvarla(t.idx, 1000);
        }
        for (const a of s.air_province ?? []) {
          // Yalnızca ÖLÇÜM (CLAUDE.md, karar 1): model tahmini grafiğe girmez
          if (a.source === "station" && a.pm10 != null) il(a.plate)[1] = a.pm10;
        }
        for (const w of s.weather ?? []) {
          if (w.boundary_layer_height == null) continue;
          const k = il(w.plate);
          k[2] = yuvarla(w.boundary_layer_height);
          k[3] = yuvarla(w.wind_speed_10m, 10);
          k[4] = yuvarla(w.wind_direction_10m);
        }
        return [s.ts, iller];
      })
      .filter(([, iller]) => Object.keys(iller).length > 0);
    return { okundu: Date.now(), kayitlar };
  },
  ["gecmis-7-gun-2"],
  { revalidate: YENILEME_SN }
);

export async function getGecmis(): Promise<GecmisKaydi[]> {
  return (await oku()).kayitlar;
}

const SAAT = 3600_000;
const ILLER = Array.from({ length: 81 }, (_, i) => i + 1);

/**
 * Haritadaki zaman çubuğu için son 24 saat, saat başına tek kayıt.
 *
 * - 18.00 saati 18.00–18.59 arasındaki turlardır (analizdeki saatlik satırlarla
 *   aynı); bir saatte birden çok tur varsa her ilin o saatteki son değeri alınır.
 * - Kaydı olmayan il `null` kalır: komşu saatten taşınmaz, ara değer üretilmez.
 * - İçinde bulunulan saat yoktur; onun yeri çubuğun sonundaki "Şimdi"dir.
 * - Önbellekteki en yeni kayıttan sonraki saatler gönderilmez: veri henüz
 *   okunmadıysa "kayıt yok" denmesin.
 */
export async function getSon24(simdi = Date.now()): Promise<Son24> {
  const { okundu, kayitlar } = await oku();
  const eski = simdi - okundu > (YENILEME_SN + 300) * 1000;
  const buSaat = Math.floor(simdi / SAAT);
  const sonKayit = kayitlar.length ? Math.floor(Date.parse(kayitlar[kayitlar.length - 1][0]) / SAAT) : -1;

  const saatler: Son24Saat[] = [];
  for (let h = buSaat - 24; h <= Math.min(buSaat - 1, sonKayit); h++) {
    const turlar = kayitlar.filter(([ts]) => Math.floor(Date.parse(ts) / SAAT) === h);
    /** Her ilin bu saatteki son değeri ve grubun son toplanma zamanı. */
    const topla = (alan: number, esas = alan): { v: (number | null)[]; zaman: string } | undefined => {
      let zaman = "";
      const v = ILLER.map((plate) => {
        for (let i = turlar.length - 1; i >= 0; i--) {
          const k = turlar[i][1][plate];
          if (!k || k[esas] == null) continue;
          if (turlar[i][0] > zaman) zaman = turlar[i][0];
          return k[alan];
        }
        return null;
      });
      return zaman ? { v, zaman } : undefined;
    };
    const trafik = topla(0);
    const pm10 = topla(1);
    const karisim = topla(2);
    saatler.push({
      ts: new Date(h * SAAT).toISOString(),
      ...(trafik && { trafik }),
      ...(pm10 && { pm10 }),
      // Rüzgâr, karışım yüksekliğiyle aynı kayıttan gelir
      ...(karisim && { karisim, ruzgar: topla(3, 2)!.v, yon: topla(4, 2)!.v }),
    });
  }
  return { eski, saatler };
}
