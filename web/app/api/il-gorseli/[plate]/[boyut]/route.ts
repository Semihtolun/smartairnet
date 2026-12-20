import { BOYUTLAR, ilBul, ilGorseli, ONBELLEK_SN, type Boyut } from "@/lib/ilGorseli";

/** /api/il-gorseli/34/dikey (1080×1350) ve /api/il-gorseli/34/yatay (1200×630). */

const hata = (mesaj: string, status: number) =>
  Response.json({ error: mesaj }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_: Request, { params }: { params: Promise<{ plate: string; boyut: string }> }) {
  const { plate, boyut } = await params;
  const il = ilBul(plate);
  if (!il) return hata("Geçersiz plaka: 1–81 arasında olmalı.", 404);
  if (!Object.hasOwn(BOYUTLAR, boyut)) return hata("Geçersiz boyut: dikey ya da yatay olmalı.", 404);

  try {
    const png = await ilGorseli(il, boyut as Boyut);
    if (!png) return hata("Bu ilin verisi şu an alınamıyor.", 503);
    return new Response(png, {
      headers: {
        "Content-Type": "image/png",
        // Vercel'in önbelleği 10 dakika; tarayıcı 1 dakikada bir yeniden sorar
        "Cache-Control": `public, max-age=60, s-maxage=${ONBELLEK_SN}`,
      },
    });
  } catch (e) {
    console.error("İl görseli üretilemedi:", (e as Error).message);
    return hata("Görsel şu an hazırlanamıyor.", 500);
  }
}
