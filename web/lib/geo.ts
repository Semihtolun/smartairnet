/**
 * Türkiye'nin sınır kutusu (biraz payla). Rüzgâr tuvali (AirField) ile
 * tanıtım sayfasındaki il noktaları (TurkiyeNow) AYNI kutuyu kullanır;
 * böylece rüzgâr izleri noktaların gerçek yerinden geçer.
 */
export const LON0 = 25.4;
export const LON1 = 45.2;
export const LAT0 = 35.6;
export const LAT1 = 42.4;

/**
 * Bu dosya hem sunucuda (lib/yogunluk.ts) hem tarayıcıda (KonumBul)
 * kullanılır: sunucuya özgü bir şey import etmeyin.
 */

/** Çokgen halkası: [boylam, enlem] noktaları (data/il-sinirlari.json). */
export type Halka = number[][];

/** Nokta, halkalardan herhangi birinin içinde mi (ışın atma yöntemi)? */
export function inside(lon: number, lat: number, rings: Halka[]): boolean {
  for (const r of rings) {
    let hit = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [x1, y1] = r[i];
      const [x2, y2] = r[j];
      if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) hit = !hit;
    }
    if (hit) return true;
  }
  return false;
}

/**
 * Noktanın halkaların kenarına en kısa uzaklığı (km). Noktanın çevresinde
 * düzlem yaklaşımı (eşdikdörtgen); il ölçeğinde hata önemsizdir.
 */
export function sinirUzakligiKm(lon: number, lat: number, rings: Halka[]): number {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const ky = 110.57;
  let enAz = Infinity;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = (r[j][0] - lon) * kx;
      const ay = (r[j][1] - lat) * ky;
      const bx = (r[i][0] - lon) * kx;
      const by = (r[i][1] - lat) * ky;
      const dx = bx - ax;
      const dy = by - ay;
      const uz2 = dx * dx + dy * dy;
      // Noktanın (orijin) kenar üzerindeki izdüşümü, kenarla sınırlı
      const t = uz2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / uz2)) : 0;
      enAz = Math.min(enAz, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return enAz;
}
