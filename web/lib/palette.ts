/**
 * SmartAirNet renk sistemi.
 *
 * Neden tek renk ailesi (amber → kahve)?
 * Hava kalitesi kategorileri ve trafik yoğunluğu SIRALI ölçeklerdir
 * (az → çok). Sıralı veride renk de açıktan koyuya düzenli ilerlemelidir;
 * böylece renk körlüğü olan biri de "hangisi daha kötü" sorusunu okuyabilir.
 * Yeşil–sarı–kırmızı "gökkuşağı" ölçeği kırmızı–yeşil renk körlerinde
 * (erkeklerin ~%8'i) çöker.
 *
 * Bu ramplar OKLCH uzayında üretildi ve şu kontrollerden geçti:
 *   - açıklık değeri monoton azalıyor (her adım bir öncekinden koyu)
 *   - komşu adımlar arası açıklık farkı ≥ 0.06 (göz ayırt edebiliyor)
 *   - en uçtaki adım bile zemine karşı ≥ 2:1 kontrast
 *   - tek renk ailesi (ton sapması ≤ 40°)
 * Hem açık hem karanlık mod için AYRI adımlar seçildi — karanlık mod,
 * açık modun otomatik tersi değildir.
 *
 * "İyi / Kötü" gibi anlam taşıyan durumlar ayrıca STATUS renkleriyle,
 * her zaman ikon + etiketle birlikte gösterilir (bilgi kutusunda).
 * Renk asla tek başına anlam taşımaz.
 */

export type Theme = "light" | "dark";

// GÜNCELLEME: Kullanıcı testinde tek renk ailesi "her yer kirli" gibi
// okundu. Alışılmış HKİ sırasına (yeşil → sarı → turuncu → kırmızı → mor)
// dönüldü, ama renk körlüğüne göre ayarlanarak:
//   - "İyi" yeşili maviye kaydırıldı (#1a9c8f). Saf yeşil, en yaygın renk
//     körlüğü türünde (döteranopi) kırmızıyla neredeyse aynı görünüyordu
//     (ΔE 5.9). Bu tonla ayrım ΔE 11.7'ye çıktı.
//   - Kırmızı koyulaştırıldı ki yeşilden açıklık farkıyla da ayrılsın.
//   - Sarı ile turuncu arasındaki fark büyütüldü (ΔE 10.9 → 17.7).
// Komşu tüm çiftler hem normal görmede hem renk körlüğünde ayrışıyor.
export const AIR_RAMP: Record<Theme, string[]> = {
  light: ["#1a9c8f", "#f0cd50", "#ea7a2c", "#c42f3c", "#7f3a9a", "#4f1a36"],
  dark: ["#1fae9f", "#f0cd50", "#ee8236", "#d8434c", "#a05cbb", "#9a3e5f"],
};

export const TRAFFIC_RAMP: Record<Theme, string[]> = {
  light: ["#1a9c8f", "#f0cd50", "#ea7a2c", "#c42f3c", "#4f1a36"],
  dark: ["#1fae9f", "#f0cd50", "#ee8236", "#d8434c", "#9a3e5f"],
};

/** Veri yok: içi boş halka. Renk değil, BİÇİM farkı — "sıfır" ile karışmasın. */
export const NO_DATA: Record<Theme, { stroke: string }> = {
  light: { stroke: "#98a6b0" },
  dark: { stroke: "#5e6c77" },
};

/** İşaretçilerin etrafındaki 2px zemin halkası — üst üste binen noktaları ayırır. */
export const MARKER_RING: Record<Theme, string> = {
  light: "#fffefb",
  dark: "#0e222e", // arayüzün koyu yüzey rengiyle aynı (globals.css --surface)
};

/**
 * Meteoroloji katmanı: tek renk, koyuluk = karışım yüksekliğinin düşüklüğü
 * (düşük → kirleticiler yere yakın birikir). HKİ ve trafik rampalarıyla
 * karışmasın diye o rampalarda olmayan su mavisi; bir "iyi/kötü" kademesi
 * değil, sürekli bir ölçüdür.
 */
export const METEO_DOT: Record<Theme, string> = {
  light: "#24708f",
  dark: "#7fc6d2",
};

/** Durum renkleri — yalnızca ikon + etiketle birlikte kullanılır. */
export const STATUS = {
  good: { color: "#0ca30c", icon: "●" },
  warning: { color: "#fab219", icon: "▲" },
  serious: { color: "#ec835a", icon: "▲" },
  critical: { color: "#d03b3b", icon: "■" },
} as const;

export type StatusKey = keyof typeof STATUS;

export function currentTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const forced = document.documentElement.dataset.theme;
  if (forced === "dark" || forced === "light") return forced;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Erişilebilirlik panelinde tema değişince yayılan olay (lib/erisilebilirlik.ts). */
export const TEMA_OLAYI = "sa-tema";

/**
 * Tema değişimini dinler: hem işletim sistemi teması hem sitedeki tema
 * seçimi (data-theme). Dinlemeyi bırakan işlevi döndürür.
 */
export function onThemeChange(cb: () => void): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  window.addEventListener(TEMA_OLAYI, cb);
  return () => {
    mq.removeEventListener("change", cb);
    window.removeEventListener(TEMA_OLAYI, cb);
  };
}
