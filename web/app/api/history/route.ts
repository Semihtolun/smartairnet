import { NextResponse } from "next/server";
import { getGecmis } from "@/lib/gecmis";

/**
 * Tek bir ilin son 7 günlük zaman serisi: /api/history?plate=61
 *
 * 24 saat / 3 gün / 7 gün seçimi tarayıcıda yapılır; düğmeye basınca yeni
 * istek gitmez.
 */
export async function GET(request: Request) {
  const plate = Number(new URL(request.url).searchParams.get("plate"));
  if (!Number.isInteger(plate) || plate < 1 || plate > 81) {
    return NextResponse.json({ error: "Geçerli bir plaka kodu verin (1–81)." }, { status: 400 });
  }
  try {
    const series = (await getGecmis())
      .map(([ts, iller]) => ({ ts, congestion: iller[plate]?.[0] ?? null, pm10: iller[plate]?.[1] ?? null }))
      .filter((p) => p.congestion !== null || p.pm10 !== null);
    return NextResponse.json(
      { plate, series },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" } }
    );
  } catch (err) {
    console.error("Geçmiş okunamadı:", err);
    return NextResponse.json({ error: "Veri kaynağına ulaşılamadı." }, { status: 500 });
  }
}
