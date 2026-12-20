/**
 * İl kartı (tarayıcı) ile il sayfasının özeti (sunucu) aynı yazımı kullansın
 * diye ayrı dosyada: "use client" dosyasındaki işlev sunucuda çağrılamaz.
 */

export function fmt(n: number, digits = 1): string {
  return n.toLocaleString("tr-TR", { maximumFractionDigits: digits });
}

/** Meteorolojik yön (rüzgârın geldiği yön) → "kuzeydoğudan" gibi. */
export function windFrom(deg: number): string {
  const names = ["kuzeyden", "kuzeydoğudan", "doğudan", "güneydoğudan", "güneyden", "güneybatıdan", "batıdan", "kuzeybatıdan"];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/** Beaufort ölçeğine göre sadeleştirilmiş adlar (km/s). */
export function ruzgarAdi(kmh: number): string {
  if (kmh < 6) return "Çok hafif";
  if (kmh < 20) return "Hafif";
  if (kmh < 39) return "Orta";
  if (kmh < 62) return "Kuvvetli";
  return "Fırtına";
}
