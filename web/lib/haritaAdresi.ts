/**
 * Harita görünümünün adresi: /harita?il=34&katman=trafik
 *
 * - Adreste Türkçe katman adları; kodda MapView'ın iç adları (air/traffic/meteo).
 * - Geçersiz il ya da katman sessizce yok sayılır (null döner).
 * - Adres yalnızca tarayıcıda okunur (MapView, useEffect). Sunucu sayfası
 *   searchParams'a bakmaz: bakarsa /harita dinamikleşir ve 5 dakikalık
 *   önbelleği (revalidate = 300) bozulur.
 */

import type { Katman } from "@/components/IlKarti";

export const KATMAN_ADRES: Record<Katman, string> = { air: "hava", traffic: "trafik", meteo: "meteo" };

const ADRES_KATMAN: Record<string, Katman> = { hava: "air", trafik: "traffic", meteo: "meteo" };

export function katmanOku(deger: string | null): Katman | null {
  if (deger == null) return null;
  // "TRAFIK" Türkçe küçültmede "trafık" olur: ı → i ile ikisi de kabul edilir
  return ADRES_KATMAN[deger.trim().toLocaleLowerCase("tr").replace(/ı/g, "i")] ?? null;
}

/** "34" → 34; 1–81 dışı, ondalıklı ya da sayı olmayan değer → null. */
export function ilOku(deger: string | null, iller: { plate: number }[]): number | null {
  if (deger == null || !/^\d{1,2}$/.test(deger.trim())) return null;
  const n = Number(deger.trim());
  return iller.some((p) => p.plate === n) ? n : null;
}

/** Adresin sorgu kısmı; il yoksa yalnızca katman. Diğer parametreler korunur. */
export function haritaSorgusu(mevcut: string, layer: Katman, plate: number | null): string {
  const q = new URLSearchParams(mevcut);
  if (plate != null) q.set("il", String(plate));
  else q.delete("il");
  q.set("katman", KATMAN_ADRES[layer]);
  // Okunaklı sıra: il önce, katman sonra
  const il = q.get("il");
  const katman = q.get("katman")!;
  q.delete("il");
  q.delete("katman");
  const sira = new URLSearchParams();
  if (il) sira.set("il", il);
  sira.set("katman", katman);
  q.forEach((v, k) => sira.append(k, v));
  return `?${sira.toString()}`;
}

/** Paylaşılacak tam bağlantı. */
export function haritaBaglantisi(plate: number, layer: Katman): string {
  return `${window.location.origin}/harita${haritaSorgusu("", layer, plate)}`;
}
