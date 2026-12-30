/**
 * Güncel hava ölçümünün kaynağı (collector/sources/waqi.py).
 *
 * Değerler Bakanlığın resmî istasyonlarından gelir, WAQI yeniden yayınlar.
 * İkisine de atıf kullanım şartıdır; kaldırmayın. Değer o anki ölçüm değil,
 * son 24 saatin ortalamasıdır (İBB ölçümleriyle doğrulandı, CLAUDE.md karar 32).
 */
export const WAQI = { ad: "World Air Quality Index Project", adres: "https://waqi.info/" };
export const ULUSAL_AG = {
  ad: "Ulusal Hava Kalitesi İzleme Ağı",
  // www ile açılmaz: sertifika hatası (Aralık 2026)
  adres: "https://havaizleme.gov.tr/",
};

/** Kayıt 24 saatlik ortalama mı? Eski ve başka kaynaklı kayıtlarda alan yoktur. */
export function gunlukOrtalama(rec: unknown): boolean {
  return (rec as { avg?: string } | null | undefined)?.avg === "24h";
}
