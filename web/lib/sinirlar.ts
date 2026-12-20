import type { Halka } from "@/lib/geo";

/**
 * İl sınırları (data/il-sinirlari.json, ~90 KB): plaka → halkalar, [boylam, enlem].
 *
 * Dinamik import: ana pakete girmez, harita onu beklemeden açılır. Bir kez
 * yüklenir; harita boyası (MapView) ve "Konumumu bul" (KonumBul) aynı kopyayı
 * kullanır. Yalnızca tarayıcı için (sunucu: lib/yogunluk.ts).
 */
export type Sinirlar = Record<string, Halka[]>;

let soz: Promise<Sinirlar> | null = null;

export function sinirlariYukle(): Promise<Sinirlar> {
  soz ??= import("@/data/il-sinirlari.json")
    .then((m) => m.default as unknown as Sinirlar)
    .catch((e) => {
      soz = null; // sonraki çağrıda yeniden denensin
      throw e;
    });
  return soz;
}
