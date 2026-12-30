/**
 * Güncel hava ölçümünün kaynağı (collector/sources/waqi.py).
 *
 * Değerler Bakanlığın resmî istasyonlarından gelir, WAQI yeniden yayınlar.
 * İkisine de atıf kullanım şartıdır; kaldırmayın. PM10 o anki ölçüm değil, son
 * 24 saatin ortalamasıdır; NO₂ saatliktir (doğrulama: CLAUDE.md karar 32).
 */
export const WAQI = { ad: "World Air Quality Index Project", adres: "https://waqi.info/" };
export const ULUSAL_AG = {
  ad: "Ulusal Hava Kalitesi İzleme Ağı",
  // www ile açılmaz: sertifika hatası (Aralık 2026)
  adres: "https://havaizleme.gov.tr/",
};

/** Kayıt WAQI'den mi (PM10'u 24 saatlik ortalama)? Eski ve başka kaynaklı kayıtlarda alan yoktur. */
export function gunlukOrtalama(rec: unknown): boolean {
  return (rec as { avg?: string } | null | undefined)?.avg === "24h";
}

/** Değerin kaç saatlik olduğu: "24 saatlik" ya da "saatlik". Başka kaynaklı kayıtta boş. */
export function olcumSuresi(rec: unknown, pollutant: string): string {
  if (!gunlukOrtalama(rec)) return "";
  return pollutant === "pm10" ? "24 saatlik" : "saatlik";
}
