import provinces from "@/data/provinces.json";
import type { Snapshot } from "@/lib/firebase";

/**
 * Firebase kurulmadan önce haritayı gerçek veriyle doldurmak için.
 *
 * Open-Meteo API anahtarı istemez ve tek çağrıda 1.000 koordinata kadar veri
 * döndürür — bu yüzden 81 il tek istekte alınır. Böylece Firestore, TomTom
 * veya GitHub Actions kurulmadan önce sistemin çalıştığını görebilirsiniz.
 *
 * Bu YEDEK yoldur, asıl yol değil. Firestore devreye girdiğinde page.tsx
 * otomatik olarak snapshot'a döner ve bu dosya devre dışı kalır. Burada
 * trafik verisi YOKTUR (TomTom anahtar ister), sadece hava kalitesi gelir.
 */

const AIR_VARS = [
  "pm10",
  "pm2_5",
  "nitrogen_dioxide",
  "sulphur_dioxide",
  "ozone",
  "carbon_monoxide",
];

export async function fetchDemoSnapshot(): Promise<Snapshot | null> {
  const list = provinces as { plate: number; name: string; lat: number; lon: number }[];

  const url = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
  url.searchParams.set("latitude", list.map((p) => p.lat).join(","));
  url.searchParams.set("longitude", list.map((p) => p.lon).join(","));
  url.searchParams.set("current", AIR_VARS.join(","));
  url.searchParams.set("timezone", "UTC");

  try {
    const res = await fetch(url.toString(), { next: { revalidate: 900 } });
    if (!res.ok) return null;

    const payload = await res.json();
    // Tek konumda dict, çoklu konumda dizi döner — ikisini de normalize et.
    const items = Array.isArray(payload) ? payload : [payload];

    const air_model = list.map((p, i) => {
      const current = items[i]?.current ?? {};
      const rec: Record<string, unknown> = { plate: p.plate, name: p.name };
      for (const v of AIR_VARS) rec[v] = current[v] ?? null;
      return rec;
    });

    return {
      ts: new Date().toISOString(),
      sources: ["open-meteo-demo"],
      air_model: air_model as Snapshot["air_model"],
    };
  } catch (err) {
    console.error("Demo veri alınamadı:", err);
    return null;
  }
}
