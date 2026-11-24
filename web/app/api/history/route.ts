import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";

/**
 * Tek bir ilin zaman serisi — grafik sayfası için.
 *
 * /api/history?plate=61&hours=48
 *
 * Snapshot'lar il bazında değil tur bazında saklandığı için, burada okunan
 * dokümanlardan istenen il filtrelenir. 48 saat = ~192 doküman okuması;
 * ISR cache'i bunu kullanıcı başına değil, saat başına bir kez yapar.
 */
export const revalidate = 600;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const plate = Number(searchParams.get("plate"));
  const hours = Math.min(Number(searchParams.get("hours") ?? 48), 168);

  if (!plate || plate < 1 || plate > 81) {
    return NextResponse.json({ error: "Geçerli bir plaka kodu verin (1–81)." }, { status: 400 });
  }

  const since = new Date(Date.now() - hours * 3600_000).toISOString().replace(/\.\d{3}Z$/, "Z");

  try {
    const query = await db()
      .collection("snapshots")
      .where("ts", ">=", since)
      .orderBy("ts")
      .get();

    const series = query.docs
      .filter((d) => d.id !== "latest")
      .map((d) => {
        const snap = d.data();
        const traffic = (snap.traffic ?? []).find((r: any) => r.plate === plate);
        // Yalnızca ÖLÇÜM verisi (CLAUDE.md, karar 1). Model tahmini (air_model)
        // grafiğe girmez; il özetinde kaynak "station" değilse hava değeri boş kalır.
        const prov = (snap.air_province ?? []).find((r: any) => r.plate === plate);
        const air = prov?.source === "station" ? prov : null;
        const weather = (snap.weather ?? []).find((r: any) => r.plate === plate);

        if (!traffic && !air) return null;

        return {
          ts: snap.ts,
          // Düşük güvenilirlikli trafik ölçümü grafiğe girmez (analizle tutarlı)
          congestion: traffic && !traffic.low_conf ? traffic.idx ?? null : null,
          currentSpeed: traffic?.cur ?? null,
          pm10: air?.pm10 ?? null,
          pm25: air?.pm2_5 ?? null,
          no2: air?.nitrogen_dioxide ?? null,
          stationCount: air?.station_count ?? 0,
          windSpeed: weather?.wind_speed_10m ?? null,
          temperature: weather?.temperature_2m ?? null,
        };
      })
      .filter(Boolean);

    return NextResponse.json(
      { plate, hours, count: series.length, series },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" } }
    );
  } catch (err) {
    console.error("Geçmiş okunamadı:", err);
    return NextResponse.json({ error: "Veri kaynağına ulaşılamadı." }, { status: 500 });
  }
}
