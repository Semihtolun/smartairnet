import { NextResponse } from "next/server";
import { getSon24 } from "@/lib/gecmis";

/**
 * Haritadaki "Son 24 saat" çubuğu: /api/son24
 *
 * Saat başına tek kayıt, il değerleri plaka sırasıyla (1–81). Firestore'a
 * ayrı sorgu açmaz; il grafikleriyle aynı önbellekten üretilir (lib/gecmis.ts).
 */
export async function GET(_istek: Request) {
  try {
    const veri = await getSon24();
    return NextResponse.json(veri, {
      headers: {
        // Önbellek bayatsa Next arka planda yeniler: bu yanıt saklanmaz, istemci bir kez daha sorar
        "Cache-Control": veri.eski ? "no-store" : "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    console.error("Son 24 saat okunamadı:", (err as Error).message);
    return NextResponse.json({ error: "Geçmiş veriye şu an ulaşılamıyor." }, { status: 500 });
  }
}
