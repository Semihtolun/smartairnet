import { NextResponse } from "next/server";
import { getYogunluk, yogunlukVar } from "@/lib/yogunluk";

/** Bir ilde trafiğin şu an en yoğun olduğu yerler: /api/yogun?plate=61 */
export async function GET(request: Request) {
  const plate = Number(new URL(request.url).searchParams.get("plate"));
  if (!Number.isInteger(plate) || plate < 1 || plate > 81) {
    return NextResponse.json({ error: "Geçerli bir plaka kodu verin (1–81)." }, { status: 400 });
  }
  if (!yogunlukVar()) {
    return NextResponse.json({ error: "Trafik haritası için TomTom anahtarı tanımlı değil." }, { status: 503 });
  }
  try {
    return NextResponse.json(await getYogunluk(plate), {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (err) {
    // İleti TomTom adresini (ve anahtarı) içerebilir; istemciye gönderilmez
    console.warn("Yoğunluk hesaplanamadı:", plate, (err as Error).message.replace(/key=[^&\s]+/g, "key=…"));
    return NextResponse.json({ error: "Anlık trafik verisi şu an alınamıyor." }, { status: 502 });
  }
}
